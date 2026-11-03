import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import readline from 'node:readline';

// Where another app's window is on screen, for the overlay (docs/overlay-plan.md).
// Electron can't ask that about a window it doesn't own, so one long-lived PowerShell asks
// Windows for it: about a second to start, then about 50 ms per question. Read-only: it
// looks windows up and never moves, focuses or sends anything to them.

// A rectangle in physical screen pixels, as Windows reports it.
export type ScreenRect = { x: number; y: number; width: number; height: number };

export type WindowPlace = {
  client: ScreenRect; // the client area: what the window capture shows
  frame: ScreenRect; // the visible frame (title bar and borders included)
  foreground: string; // the handle of the window in front right now (maybe this one)
  minimized: boolean;
};

// "window:4721136:1" -> "4721136", the window handle (HWND) a capture source's id carries.
export function handleFromSourceId(sourceId: string): string | null {
  return /^window:(\d+):\d+$/.exec(sourceId)?.[1] ?? null;
}

// One answer from the helper: "gone" when the window no longer exists, otherwise
// "cx cy cw ch fl ft fr fb foreground minimized" (client origin and size, frame edges, the
// foreground window's handle, 0/1).
export function parsePlace(line: string): WindowPlace | null {
  const words = line.trim().split(/\s+/);
  const parts = words.map(Number);
  if (parts.length !== 10 || parts.some((n) => !Number.isInteger(n))) return null;
  const [cx, cy, cw, ch, fl, ft, fr, fb, , minimized] = parts;
  return {
    client: { x: cx, y: cy, width: cw, height: ch },
    frame: { x: fl, y: ft, width: fr - fl, height: fb - ft },
    foreground: words[8],
    minimized: minimized === 1,
  };
}

// The helper: compiles a few Windows calls once, then answers one handle per line. Only a
// handle of digits is ever written to it (see locate), so nothing else can reach the shell.
const HELPER = String.raw`
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class Place {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
}
"@
[Console]::Out.WriteLine("ready")
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $h = [IntPtr][long]$line
  if (-not [Place]::IsWindow($h)) { [Console]::Out.WriteLine("gone"); continue }
  $c = New-Object Place+RECT; [void][Place]::GetClientRect($h, [ref]$c)
  $p = New-Object Place+POINT; [void][Place]::ClientToScreen($h, [ref]$p)
  $f = New-Object Place+RECT; [void][Place]::DwmGetWindowAttribute($h, 9, [ref]$f, 16)
  $front = [long][Place]::GetForegroundWindow()
  $min = [int][Place]::IsIconic($h)
  [Console]::Out.WriteLine("$($p.X) $($p.Y) $($c.Right) $($c.Bottom) $($f.Left) $($f.Top) $($f.Right) $($f.Bottom) $front $min")
}
`;

export class WindowLocator {
  private shell: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  // Answers come back in the order questions went out: one waiting promise per question.
  private waiting: ((line: string | null) => void)[] = [];

  // Starts the helper, once. Resolves when it can answer; rejects if PowerShell won't run.
  start(): Promise<void> {
    this.ready ??= new Promise((resolve, reject) => {
      const shell = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
        windowsHide: true,
      });
      this.shell = shell;
      const lines = readline.createInterface({ input: shell.stdout });
      let started = false;
      lines.on('line', (line) => {
        if (!started) {
          started = line.trim() === 'ready';
          if (started) resolve();
          return;
        }
        this.waiting.shift()?.(line);
      });
      shell.on('error', (error) => reject(error));
      shell.on('exit', () => {
        if (!started) reject(new Error('The window locator stopped before it was ready.'));
        for (const answer of this.waiting.splice(0)) answer(null);
        this.shell = null;
        this.ready = null;
      });
      shell.stdin.write(HELPER + '\n');
    });
    return this.ready;
  }

  // Where the window with this handle is now; null if it's gone or the helper isn't running.
  async locate(handle: string): Promise<WindowPlace | null> {
    if (!/^\d+$/.test(handle)) return null;
    await this.start();
    const shell = this.shell;
    if (!shell) return null;
    const line = await new Promise<string | null>((resolve) => {
      this.waiting.push(resolve);
      shell.stdin.write(handle + '\n');
    });
    return line === null || line.trim() === 'gone' ? null : parsePlace(line);
  }

  stop(): void {
    this.shell?.stdin.end();
    this.shell = null;
    this.ready = null;
  }
}
