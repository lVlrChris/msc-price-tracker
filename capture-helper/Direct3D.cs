using System;
using System.Runtime.InteropServices;
using Windows.Graphics.DirectX.Direct3D11;
using WinRT;

// The few Direct3D 11 calls a capture needs: a device for the frame pool, and copying part of a
// frame from the graphics card into ordinary memory. Called through each COM interface's table of
// functions (its vtable) by position, which saves pulling in a whole Direct3D library for five calls.
static unsafe class Direct3D
{
    [DllImport("d3d11.dll")]
    static extern int D3D11CreateDevice(IntPtr adapter, int driverType, IntPtr software, uint flags,
        IntPtr levels, uint levelCount, uint sdkVersion, out IntPtr device, out int level, out IntPtr context);

    [DllImport("d3d11.dll")]
    static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgiDevice, out IntPtr graphicsDevice);

    const int HardwareDriver = 1;
    const uint BgraSupport = 0x20; // needed for the capture's pixel format
    const uint SdkVersion = 7;
    const uint FormatBgra = 87; // DXGI_FORMAT_B8G8R8A8_UNORM
    const uint UsageStaging = 3; // a texture the processor can read
    const uint CpuRead = 0x20000;
    const int MapRead = 1;

    static readonly Guid DxgiDeviceId = new("54ec77fa-1377-44e6-8c32-88fd5f44c84c");
    static readonly Guid Texture2DId = new("6f15aaf2-d208-4e89-9ab4-489535d34f9c");

    static readonly Guid MultithreadId = new("9B7E4E00-342C-4106-A19F-4F2704F689F0"); // ID3D11Multithread

    public static IntPtr Device { get; private set; }
    public static IntPtr Context { get; private set; }
    public static IDirect3DDevice WinRTDevice { get; private set; } = null!;
    static IntPtr multithread;

    public static void Start()
    {
        Check(D3D11CreateDevice(IntPtr.Zero, HardwareDriver, IntPtr.Zero, BgraSupport, IntPtr.Zero, 0,
            SdkVersion, out var device, out _, out var context), "create a Direct3D device");
        var dxgiId = DxgiDeviceId;
        Check(Marshal.QueryInterface(device, ref dxgiId, out var dxgi), "get the DXGI device");
        Check(CreateDirect3D11DeviceFromDXGIDevice(dxgi, out var inspectable), "wrap the device");
        Marshal.Release(dxgi);
        Device = device;
        Context = context;
        WinRTDevice = MarshalInterface<IDirect3DDevice>.FromAbi(inspectable);
        Marshal.Release(inspectable);

        // The capture's frame pool uses this device from threads of its own, and holds Direct3D's
        // lock while it hands us a frame. With a lock of our own as well, a grab holding ours and
        // waiting for Direct3D's, and the pool holding Direct3D's and waiting for ours, would wait
        // for each other forever. So there's one lock, Direct3D's: protection on, and Hold takes it.
        var multithreadId = MultithreadId;
        Check(Marshal.QueryInterface(context, ref multithreadId, out multithread), "get the device lock");
        // ID3D11Multithread: Enter, Leave, SetMultithreadProtected are its 4th to 6th functions.
        ((delegate* unmanaged[Stdcall]<IntPtr, int, int>)Vtable(multithread)[5])(multithread, 1);
    }

    // Direct3D's lock, for the immediate context: it isn't safe to use from two threads at once.
    // A thread that already holds it can take it again. `using (Direct3D.Hold()) { ... }`.
    public static Held Hold()
    {
        ((delegate* unmanaged[Stdcall]<IntPtr, void>)Vtable(multithread)[3])(multithread);
        return new Held();
    }

    public readonly struct Held : IDisposable
    {
        public void Dispose() => ((delegate* unmanaged[Stdcall]<IntPtr, void>)Vtable(multithread)[4])(multithread);
    }

    // The Direct3D texture behind a capture frame's surface. Release it when done.
    public static IntPtr TextureOf(IDirect3DSurface surface)
    {
        var access = surface.As<IDirect3DDxgiInterfaceAccess>();
        var id = Texture2DId;
        return access.GetInterface(ref id);
    }

    [StructLayout(LayoutKind.Sequential)]
    struct TextureDesc
    {
        public uint Width, Height, MipLevels, ArraySize, Format, SampleCount, SampleQuality,
            Usage, BindFlags, CpuAccessFlags, MiscFlags;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct Box
    {
        public uint Left, Top, Front, Right, Bottom, Back;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct Mapped
    {
        public byte* Data;
        public uint RowPitch, DepthPitch;
    }

    // A texture of this size the processor can read, to copy frames into. Release it when done.
    public static IntPtr CreateStaging(int width, int height) => CreateTexture(width, height, UsageStaging, CpuRead);

    // A texture of this size on the graphics card, to keep a copy of a frame in. Release it when done.
    public static IntPtr CreateFrameCopy(int width, int height) => CreateTexture(width, height, 0, 0);

    static IntPtr CreateTexture(int width, int height, uint usage, uint cpuAccess)
    {
        var desc = new TextureDesc
        {
            Width = (uint)width, Height = (uint)height, MipLevels = 1, ArraySize = 1,
            Format = FormatBgra, SampleCount = 1, Usage = usage, CpuAccessFlags = cpuAccess,
        };
        IntPtr texture;
        // ID3D11Device::CreateTexture2D is the device's 6th function (after IUnknown's 3,
        // CreateBuffer and CreateTexture1D).
        var create = (delegate* unmanaged[Stdcall]<IntPtr, TextureDesc*, IntPtr, IntPtr*, int>)Vtable(Device)[5];
        Check(create(Device, &desc, IntPtr.Zero, &texture), "create a texture");
        return texture;
    }

    // Copies all of `source` into `target`, on the graphics card; both are the same size. Call
    // with Hold() held.
    public static void CopyWhole(IntPtr target, IntPtr source)
    {
        // ID3D11DeviceContext::CopyResource is the context's 48th function.
        var copy = (delegate* unmanaged[Stdcall]<IntPtr, IntPtr, IntPtr, void>)Vtable(Context)[47];
        copy(Context, target, source);
    }

    // Copies the rectangle at (x, y) of `source` into `staging` (which is exactly that size), then
    // into `pixels` as RGBA rows, since the app's pixel code works on RGBA like a canvas does.
    // Every pixel comes out opaque. Call with Hold() held.
    public static void CopyRegion(IntPtr source, IntPtr staging, int x, int y, int width, int height, byte[] pixels)
    {
        var vtable = Vtable(Context);
        // ID3D11DeviceContext: Map is its 15th function, Unmap the 16th, CopySubresourceRegion the 47th.
        var map = (delegate* unmanaged[Stdcall]<IntPtr, IntPtr, uint, int, uint, Mapped*, int>)vtable[14];
        var unmap = (delegate* unmanaged[Stdcall]<IntPtr, IntPtr, uint, void>)vtable[15];
        var copy = (delegate* unmanaged[Stdcall]<IntPtr, IntPtr, uint, uint, uint, uint, IntPtr, uint, Box*, void>)vtable[46];

        var box = new Box { Left = (uint)x, Top = (uint)y, Front = 0, Right = (uint)(x + width), Bottom = (uint)(y + height), Back = 1 };
        copy(Context, staging, 0, 0, 0, 0, source, 0, &box);
        Mapped mapped;
        Check(map(Context, staging, 0, MapRead, 0, &mapped), "read the frame");
        try
        {
            fixed (byte* outStart = pixels)
            {
                for (int row = 0; row < height; row++)
                {
                    uint* from = (uint*)(mapped.Data + (long)row * mapped.RowPitch);
                    uint* to = (uint*)(outStart + (long)row * width * 4);
                    for (int i = 0; i < width; i++)
                    {
                        uint bgra = from[i]; // in memory: B, G, R, A
                        to[i] = 0xFF000000u | (bgra & 0x0000FF00u) | ((bgra >> 16) & 0xFFu) | ((bgra & 0xFFu) << 16);
                    }
                }
            }
        }
        finally
        {
            unmap(Context, staging, 0);
        }
    }

    static IntPtr* Vtable(IntPtr comObject) => *(IntPtr**)comObject;

    static void Check(int hresult, string what)
    {
        if (hresult < 0) throw new InvalidOperationException($"Couldn't {what} (0x{hresult:x8}).");
    }
}

[ComImport, Guid("A9B3D012-3DF2-4EE3-B8D1-8695F457D3C1"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDirect3DDxgiInterfaceAccess
{
    IntPtr GetInterface([In] ref Guid iid);
}
