using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using Windows.Graphics;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using WinRT;

// One window's capture with Windows.Graphics.Capture, the way Microsoft's samples do it: the
// capture item is created once and kept. On Windows 10 every capture item created for a window
// leaves explorer.exe one registration it never removes (measured 2026-11-10), and Chromium's own
// window capture creates a new item before every frame, which is why the app no longer uses it.
//
// Frames arrive on a thread of the frame pool, which holds Direct3D's lock while it hands one over.
// Each is copied, on the graphics card, into a texture of our own and handed straight back, so
// grabs never touch the pool's frames. Grab copies the window's client area (the part inside the
// title bar and borders) of that copy into ordinary memory. Locks are always taken in one order
// (`sync` is never held while taking Direct3D's), or two threads could wait for each other forever.
sealed class WindowCapture : IDisposable
{
    const int FirstFrameTimeoutMs = 5000;
    const int Buffers = 2;
    const DirectXPixelFormat Format = DirectXPixelFormat.B8G8R8A8UIntNormalized;

    readonly IntPtr window;
    readonly GraphicsCaptureItem item;
    readonly Direct3D11CaptureFramePool pool;
    readonly GraphicsCaptureSession session;
    readonly Stopwatch clock = Stopwatch.StartNew();

    // Guards the counts below; never held while calling into the pool or its frames.
    readonly object sync = new();
    long frames; // how many frames have arrived
    long framesAtGrab; // `frames` at the last grab
    long lastFrameAtMs;
    bool closed;
    bool disposed;

    // Only touched with Direct3D.Hold() held: the latest frame's copy and its size.
    SizeInt32 poolSize; // also only touched on the pool's thread
    IntPtr copy;
    SizeInt32 copySize, contentSize;

    // One grab at a time per capture: they share the staging texture and the pixel buffers. The
    // staging texture is the client area's size, so an area's grab fits in it too. Whole frames and
    // areas each keep their own buffer, so switching between them doesn't allocate every time.
    readonly object grabbing = new();
    IntPtr staging;
    int stagingWidth, stagingHeight;
    byte[] pixels = Array.Empty<byte>();
    byte[] areaPixels = Array.Empty<byte>();

    public WindowCapture(IntPtr window)
    {
        this.window = window;
        item = CreateItem(window);
        poolSize = item.Size;
        pool = Direct3D11CaptureFramePool.CreateFreeThreaded(Direct3D.WinRTDevice, Format, Buffers, poolSize);
        session = pool.CreateCaptureSession(item);
        item.Closed += (_, _) =>
        {
            lock (sync) { closed = true; Monitor.PulseAll(sync); }
        };
        pool.FrameArrived += (_, _) => OnFrame();
        session.StartCapture();
    }

    void OnFrame()
    {
        try
        {
            ReceiveFrame();
        }
        catch (Exception error)
        {
            Console.Error.WriteLine($"Capture helper: a frame failed: {error.Message}");
        }
    }

    void ReceiveFrame()
    {
        using var frame = pool.TryGetNextFrame();
        if (frame == null) return;
        var size = frame.ContentSize;
        if (size.Width != poolSize.Width || size.Height != poolSize.Height)
        {
            // The window changed size: buffers of the new size from the next frame on. This frame
            // was cut to the old size, so it's dropped.
            poolSize = size;
            pool.Recreate(Direct3D.WinRTDevice, Format, Buffers, poolSize);
            return;
        }
        var description = frame.Surface.Description;
        var texture = Direct3D.TextureOf(frame.Surface);
        try
        {
            using (Direct3D.Hold())
            {
                if (disposed) return;
                if (copy == IntPtr.Zero || copySize.Width != description.Width || copySize.Height != description.Height)
                {
                    if (copy != IntPtr.Zero) Marshal.Release(copy);
                    copy = Direct3D.CreateFrameCopy(description.Width, description.Height);
                    copySize = new SizeInt32 { Width = description.Width, Height = description.Height };
                }
                Direct3D.CopyWhole(copy, texture);
                contentSize = size;
            }
        }
        finally
        {
            Marshal.Release(texture);
        }
        lock (sync)
        {
            frames++;
            lastFrameAtMs = clock.ElapsedMilliseconds;
            Monitor.PulseAll(sync);
        }
    }

    public readonly record struct Grabbed(int Width, int Height, byte[] Pixels, long AgeMs);

    // Part of the client area, in its pixels from its top-left corner.
    public readonly record struct Area(int X, int Y, int Width, int Height);

    // The latest frame's client area, or `area` of it, as RGBA. `write` gets the pixels while
    // they're still this capture's own buffer, which the next grab reuses.
    public void Grab(Action<Grabbed> write, Area? area = null)
    {
        long ageMs;
        lock (sync)
        {
            // A minimised window sends no frames at all.
            var until = clock.ElapsedMilliseconds + FirstFrameTimeoutMs;
            while (frames == 0 && !closed)
            {
                var left = until - clock.ElapsedMilliseconds;
                if (left <= 0) throw new InvalidOperationException("The window shows nothing. Is it minimised?");
                Monitor.Wait(sync, (int)left);
            }
            if (closed) throw new InvalidOperationException("The captured window was closed.");
            framesAtGrab = frames;
            ageMs = clock.ElapsedMilliseconds - lastFrameAtMs;
        }

        lock (grabbing)
        {
            int width, height;
            byte[] grabbed;
            using (Direct3D.Hold())
            {
                if (disposed) throw new InvalidOperationException("The capture isn't open.");
                var (x, y, w, h) = ClientArea(contentSize.Width, contentSize.Height);
                if (staging == IntPtr.Zero || stagingWidth != w || stagingHeight != h)
                {
                    if (staging != IntPtr.Zero) Marshal.Release(staging);
                    staging = Direct3D.CreateStaging(w, h);
                    stagingWidth = w;
                    stagingHeight = h;
                }
                int left = x, top = y;
                width = w;
                height = h;
                if (area is { } a)
                {
                    // The window can have shrunk since the app last saw it whole.
                    if (a.X < 0 || a.Y < 0 || a.Width < 1 || a.Height < 1 || a.X + a.Width > w || a.Y + a.Height > h)
                    {
                        throw new InvalidOperationException("That area is outside the window.");
                    }
                    left = x + a.X;
                    top = y + a.Y;
                    width = a.Width;
                    height = a.Height;
                }
                ref var buffer = ref area is null ? ref pixels : ref areaPixels;
                if (buffer.Length != width * height * 4) buffer = new byte[width * height * 4];
                Direct3D.CopyRegion(copy, staging, left, top, width, height, buffer);
                grabbed = buffer;
            }
            write(new Grabbed(width, height, grabbed, ageMs));
        }
    }

    // Waits until a frame newer than the last grabbed one arrives (true), or `timeoutMs` passes
    // (false). One that came in since the grab counts at once.
    public bool WaitForFrame(int timeoutMs)
    {
        lock (sync)
        {
            var until = clock.ElapsedMilliseconds + timeoutMs;
            while (frames == framesAtGrab && !closed)
            {
                var left = until - clock.ElapsedMilliseconds;
                if (left <= 0) return false;
                Monitor.Wait(sync, (int)left);
            }
            return frames != framesAtGrab;
        }
    }

    // Where the client area is inside a frame of this size. A window's frame is either its whole
    // window rectangle (with the invisible resize borders) or just its visible frame, depending on
    // the window; whichever matches the frame's size gives the offset. Neither: the whole frame.
    (int X, int Y, int Width, int Height) ClientArea(int frameWidth, int frameHeight)
    {
        var whole = (0, 0, frameWidth, frameHeight);
        if (!Native.GetClientRect(window, out var client) || !Native.GetWindowRect(window, out var rect)) return whole;
        var origin = new Native.Point();
        if (!Native.ClientToScreen(window, ref origin)) return whole;

        Native.Rect? frame = null;
        if (Near(rect.Right - rect.Left, frameWidth) && Near(rect.Bottom - rect.Top, frameHeight)) frame = rect;
        else if (Native.DwmGetWindowAttribute(window, Native.ExtendedFrameBounds, out var visible, Marshal.SizeOf<Native.Rect>()) == 0
            && Near(visible.Right - visible.Left, frameWidth) && Near(visible.Bottom - visible.Top, frameHeight)) frame = visible;
        if (frame is not { } f) return whole;

        int x = Math.Clamp(origin.X - f.Left, 0, frameWidth);
        int y = Math.Clamp(origin.Y - f.Top, 0, frameHeight);
        int width = Math.Min(client.Right, frameWidth - x);
        int height = Math.Min(client.Bottom, frameHeight - y);
        return width > 0 && height > 0 ? (x, y, width, height) : whole;
    }

    static bool Near(int a, int b) => Math.Abs(a - b) <= 2;

    static GraphicsCaptureItem CreateItem(IntPtr window)
    {
        var interop = ActivationFactory.Get("Windows.Graphics.Capture.GraphicsCaptureItem")
            .AsInterface<IGraphicsCaptureItemInterop>();
        var itemId = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760"); // IGraphicsCaptureItem
        var pointer = interop.CreateForWindow(window, ref itemId);
        try { return GraphicsCaptureItem.FromAbi(pointer); }
        finally { Marshal.Release(pointer); }
    }

    public void Dispose()
    {
        lock (sync)
        {
            if (disposed) return;
            disposed = true;
            closed = true;
            Monitor.PulseAll(sync);
        }
        // Outside our locks: stopping the session waits for a frame the pool may be delivering.
        session.Dispose();
        pool.Dispose();
        lock (grabbing)
        using (Direct3D.Hold())
        {
            if (copy != IntPtr.Zero) Marshal.Release(copy);
            if (staging != IntPtr.Zero) Marshal.Release(staging);
            copy = staging = IntPtr.Zero;
        }
    }
}

[ComImport, Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IGraphicsCaptureItemInterop
{
    IntPtr CreateForWindow([In] IntPtr window, [In] ref Guid iid);
    IntPtr CreateForMonitor([In] IntPtr monitor, [In] ref Guid iid);
}

static class Native
{
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int X, Y; }

    public const int ExtendedFrameBounds = 9; // DWMWA_EXTENDED_FRAME_BOUNDS

    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr window, ref Point point);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out Rect value, int size);
    // So window positions come in physical pixels, the same ones the frames have.
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    public static readonly IntPtr PerMonitorAwareV2 = new(-4);
}
