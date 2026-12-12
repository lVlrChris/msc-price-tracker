using System;
using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

// Captures windows for the app. Started by electron/game/capture-helper.ts, which owns it: requests
// come in on standard input, one per line, and answers go out on standard output. It stops when
// its input closes, which also happens when the app ends without saying so. Read-only towards the
// windows it captures: it only receives their pixels and never sends them anything.
//
// Requests, each with a number the answer carries back:
//   <id> open <window handle>      start capturing a window; answers with a capture number
//   <id> grab <capture>            the latest frame's client area, as RGBA
//   <id> grab <capture> <x> <y> <width> <height>
//                                  only that part of it (client area pixels), as RGBA
//   <id> wait <capture> <ms>       answers when a frame newer than the last grab arrives (1), or not (0)
//   <id> close <capture>           stop capturing
// Every answer is a 24-byte header (little-endian 32-bit numbers: id, status 0 ok / 1 failed,
// width, height, value, payload length), then the payload: the pixels of a grab, or a failure's
// message. `value` is the capture number for open, the frame's age in ms for grab, 1/0 for wait.
// Answer 0, sent once at the start, means it's ready.
static class Program
{
    const int HeaderSize = 24;

    static readonly Stream Output = Console.OpenStandardOutput();
    static readonly object OutputLock = new();
    static readonly ConcurrentDictionary<uint, WindowCapture> Captures = new();
    static int lastCapture;

    static int Main()
    {
        Native.SetProcessDpiAwarenessContext(Native.PerMonitorAwareV2);
        try
        {
            Direct3D.Start();
        }
        catch (Exception error)
        {
            Answer(0, error);
            return 1;
        }
        Answer(0, value: 0);

        var input = new StreamReader(Console.OpenStandardInput(), Encoding.ASCII);
        string? line;
        while ((line = input.ReadLine()) != null)
        {
            var request = line;
            // Each on its own thread: a wait mustn't hold up another capture's grab.
            Task.Run(() => Handle(request));
        }
        foreach (var capture in Captures.Values) capture.Dispose();
        return 0;
    }

    static void Handle(string line)
    {
        var words = line.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (words.Length < 2 || !uint.TryParse(words[0], out var id) || id == 0) return; // nothing to answer
        try
        {
            switch (words[1])
            {
                case "open" when words.Length == 3 && long.TryParse(words[2], out var handle):
                    var window = new IntPtr(handle);
                    if (!Native.IsWindow(window)) throw new InvalidOperationException("That window doesn't exist.");
                    var number = (uint)Interlocked.Increment(ref lastCapture);
                    Captures[number] = new WindowCapture(window);
                    Answer(id, value: number);
                    break;
                case "grab" when words.Length == 3 || words.Length == 7:
                    WindowCapture.Area? area = null;
                    if (words.Length == 7)
                    {
                        if (!int.TryParse(words[3], out var x) || !int.TryParse(words[4], out var y)
                            || !int.TryParse(words[5], out var width) || !int.TryParse(words[6], out var height))
                        {
                            throw new InvalidOperationException($"Not a request: {line}");
                        }
                        area = new WindowCapture.Area(x, y, width, height);
                    }
                    Find(words[2]).Grab((frame) => Answer(id, frame.Width, frame.Height,
                        (uint)Math.Min(frame.AgeMs, uint.MaxValue), frame.Pixels), area);
                    break;
                case "wait" when words.Length == 4 && int.TryParse(words[3], out var ms) && ms >= 0 && ms <= 60_000:
                    Answer(id, value: Find(words[2]).WaitForFrame(ms) ? 1u : 0u);
                    break;
                case "close" when words.Length == 3:
                    if (uint.TryParse(words[2], out var closing) && Captures.TryRemove(closing, out var capture)) capture.Dispose();
                    Answer(id, value: 0);
                    break;
                default:
                    throw new InvalidOperationException($"Not a request: {line}");
            }
        }
        catch (Exception error)
        {
            Answer(id, error);
        }
    }

    static WindowCapture Find(string number) =>
        uint.TryParse(number, out var n) && Captures.TryGetValue(n, out var capture)
            ? capture
            : throw new InvalidOperationException("The capture isn't open.");

    static void Answer(uint id, Exception error)
    {
        var message = Encoding.UTF8.GetBytes(error.Message);
        Write(id, 1, 0, 0, 0, message, message.Length);
    }

    static void Answer(uint id, int width = 0, int height = 0, uint value = 0, byte[]? payload = null) =>
        Write(id, 0, width, height, value, payload ?? Array.Empty<byte>(), payload?.Length ?? 0);

    static void Write(uint id, uint status, int width, int height, uint value, byte[] payload, int length)
    {
        Span<byte> header = stackalloc byte[HeaderSize];
        BinaryPrimitives.WriteUInt32LittleEndian(header[0..], id);
        BinaryPrimitives.WriteUInt32LittleEndian(header[4..], status);
        BinaryPrimitives.WriteUInt32LittleEndian(header[8..], (uint)width);
        BinaryPrimitives.WriteUInt32LittleEndian(header[12..], (uint)height);
        BinaryPrimitives.WriteUInt32LittleEndian(header[16..], value);
        BinaryPrimitives.WriteUInt32LittleEndian(header[20..], (uint)length);
        lock (OutputLock)
        {
            try
            {
                Output.Write(header);
                Output.Write(payload, 0, length);
                Output.Flush();
            }
            catch (IOException)
            {
                Environment.Exit(0); // the app is gone
            }
        }
    }
}
