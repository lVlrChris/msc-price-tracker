import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { Region } from '../../shared/types.js';

// Captures windows through our own helper program (capture-helper/, C#), not Chromium's window
// capture. On Windows 10 every Windows.Graphics.Capture item made for a window leaves explorer.exe
// a registration it never removes, and Chromium makes a new item before every frame: a few hours
// of scanning left explorer so large that the Start menu and taskbar stopped answering (measured
// 2026-11-10). The helper makes one item per capture.
//
// The helper is started the first time it's needed and stops with the app: when its input closes,
// it quits, which also happens if the app crashes. Read-only towards the game: it only receives
// the window's pixels.

// One answer, as the helper writes it (see capture-helper/Program.cs): a header of six
// little-endian 32-bit numbers, then `payload`.
export type HelperAnswer = {
  id: number; // the request's number; 0 is the "ready" sent at the start
  ok: boolean;
  width: number;
  height: number;
  value: number; // the capture number for open, the frame's age in ms for grab, 1/0 for wait
  payload: Buffer; // a grab's RGBA pixels, or a failure's message
};

export const HEADER_SIZE = 24;
// No real answer comes near this (a 4K frame is 33 MB): beyond it, the stream is out of step.
const MAX_PAYLOAD = 128 * 1024 * 1024;

// Turns the helper's output back into answers. The pipe delivers it in chunks of any size, so an
// answer can arrive in many pieces, or several answers in one.
export class AnswerReader {
  private header = Buffer.alloc(HEADER_SIZE);
  private headerFilled = 0;
  private answer: HelperAnswer | null = null;
  private payloadFilled = 0;

  constructor(private readonly onAnswer: (answer: HelperAnswer) => void) {}

  push(chunk: Buffer): void {
    let at = 0;
    while (at < chunk.length) {
      if (!this.answer) {
        const taken = chunk.copy(
          this.header,
          this.headerFilled,
          at,
          at + HEADER_SIZE - this.headerFilled,
        );
        this.headerFilled += taken;
        at += taken;
        if (this.headerFilled < HEADER_SIZE) return;
        const length = this.header.readUInt32LE(20);
        if (length > MAX_PAYLOAD)
          throw new Error(`The capture helper sent ${length} bytes at once.`);
        this.answer = {
          id: this.header.readUInt32LE(0),
          ok: this.header.readUInt32LE(4) === 0,
          width: this.header.readUInt32LE(8),
          height: this.header.readUInt32LE(12),
          value: this.header.readUInt32LE(16),
          // Filled in place as the pieces come: no copying the whole frame again per piece.
          payload: Buffer.allocUnsafe(length),
        };
        this.headerFilled = 0;
        this.payloadFilled = 0;
      }
      const answer = this.answer;
      const taken = chunk.copy(answer.payload, this.payloadFilled, at);
      this.payloadFilled += taken;
      at += taken;
      if (this.payloadFilled === answer.payload.length) {
        this.answer = null;
        this.onAnswer(answer);
      }
    }
  }
}

// Part of a window's client area to grab: whole pixels, inside a 16K window.
export function isArea(value: unknown): value is Region {
  if (typeof value !== 'object' || value === null) return false;
  const { x, y, width, height } = value as Record<string, unknown>;
  const whole = (n: unknown, min: number) =>
    Number.isInteger(n) && (n as number) >= min && (n as number) <= 16_384;
  return whole(x, 0) && whole(y, 0) && whole(width, 1) && whole(height, 1);
}

// A frame's client area, as RGBA rows, and how long ago the window sent it.
export type HelperFrame = { width: number; height: number; pixels: Buffer; ageMs: number };

export class CaptureHelper {
  private child: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  private waiting = new Map<number, (answer: HelperAnswer | null) => void>();
  private lastId = 0;

  constructor(private readonly program: string) {}

  // Starts the helper, once. Resolves when it can answer.
  private start(): Promise<void> {
    this.ready ??= new Promise<void>((resolve, reject) => {
      const child = spawn(this.program, [], { windowsHide: true });
      this.child = child;
      let started = false;
      const reader = new AnswerReader((answer) => {
        if (answer.id === 0) {
          if (answer.ok) {
            started = true;
            resolve();
          } else {
            reject(
              new Error(`The capture helper couldn't start: ${answer.payload.toString('utf8')}`),
            );
          }
          return;
        }
        const answered = this.waiting.get(answer.id);
        this.waiting.delete(answer.id);
        answered?.(answer);
      });
      child.stdout.on('data', (chunk: Buffer) => {
        try {
          reader.push(chunk);
        } catch (error) {
          console.error(error);
          child.kill(); // out of step: start again on the next request
        }
      });
      child.stderr.on('data', (chunk: Buffer) => console.error(chunk.toString('utf8').trimEnd()));
      child.on('error', (error) => {
        reject(
          new Error(
            `The capture helper won't run (${error.message}). Is it built? Run npm run build:capture.`,
          ),
        );
      });
      child.on('exit', () => {
        if (!started) reject(new Error('The capture helper stopped before it was ready.'));
        for (const answered of this.waiting.values()) answered(null);
        this.waiting.clear();
        if (this.child === child) {
          this.child = null;
          this.ready = null;
        }
      });
    }).catch((error: unknown) => {
      this.ready = null; // let the next request try again
      throw error;
    });
    return this.ready;
  }

  // Starts capturing the window with this handle; resolves with the capture's number.
  async open(handle: string): Promise<number> {
    if (!/^\d+$/.test(handle)) throw new Error('Not a window handle.');
    return (await this.ask(`open ${handle}`)).value;
  }

  // The capture's latest frame, or only `area` of it (in its pixels). An area outside the window
  // fails.
  async grab(capture: number, area: Region | null = null): Promise<HelperFrame> {
    const answer = await this.ask(
      area ? `grab ${capture} ${area.x} ${area.y} ${area.width} ${area.height}` : `grab ${capture}`,
    );
    return {
      width: answer.width,
      height: answer.height,
      pixels: answer.payload,
      ageMs: answer.value,
    };
  }

  // True once a frame newer than the last grab has arrived; false if none did within `ms`.
  async waitForFrame(capture: number, ms: number): Promise<boolean> {
    return (await this.ask(`wait ${capture} ${Math.round(ms)}`)).value === 1;
  }

  async close(capture: number): Promise<void> {
    if (!this.child) return; // a stopped helper has no captures left
    await this.ask(`close ${capture}`);
  }

  stop(): void {
    this.child?.stdin.end();
    this.child = null;
    this.ready = null;
  }

  private async ask(request: string): Promise<HelperAnswer> {
    await this.start();
    const child = this.child;
    if (!child) throw new Error('The capture helper stopped.');
    const id = ++this.lastId;
    const answer = await new Promise<HelperAnswer | null>((resolve) => {
      this.waiting.set(id, resolve);
      child.stdin.write(`${id} ${request}\n`);
    });
    if (!answer) throw new Error('The capture helper stopped.');
    if (!answer.ok) throw new Error(answer.payload.toString('utf8'));
    return answer;
  }
}
