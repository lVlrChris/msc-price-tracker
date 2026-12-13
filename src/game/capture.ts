import type { CaptureFrame, Region } from '../../shared/types';
import { toDataUrl } from '../vision/image';

// The window's latest frame as raw pixels. Scanning works on these directly: encoding
// a PNG of the whole window took longer than reading the shop.
export type PixelFrame = {
  capturedAt: Date;
  pixels: ImageData;
  ageMs: number; // how old the frame was when grabbed
  helperMs: number; // how long main waited for the helper, of the whole grab
  area: Region | null; // the part of the window these pixels are; null: all of it
};

export type CaptureStream = {
  // `area`: only that part of the window, much less to send while a shop is open. Fails when it's
  // outside the window (or the helper is too old to know areas).
  grab: (area?: Region | null) => Promise<PixelFrame>;
  // Resolves when the window has sent a frame newer than the last grab. A minimised window
  // sends none, so never wait for this without a timeout.
  nextFrame: () => Promise<void>;
  // When the window last sent a new frame, as of the last grab. A minimised window stops
  // sending them.
  lastFrameAt: () => number;
  // At most this many frames a second (null: as fast as the window sends them).
  setMaxFrameRate: (fps: number | null) => Promise<void>;
  close: () => void;
};

// The longest one wait for a frame asks main for: callers race nextFrame with a shorter timer
// of their own, and a question left waiting in main shouldn't hold on much longer than that.
const FRAME_WAIT_MS = 1000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// What main threw, without the "Error invoking remote method 'capture:grab': Error: " that
// Electron puts in front of it.
function fromMain(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
}

// Opens a capture of one window. The frames come from the capture helper, through main
// (electron/game/capture-helper.ts): Chromium's own window capture leaks memory in explorer.exe on
// Windows 10. Opening is the slow part, so scan mode keeps the capture open and grabs from it.
export async function openCapture(sourceId: string): Promise<CaptureStream> {
  const capture = await window.shellApi.openCapture(sourceId).catch((error: unknown) => {
    throw fromMain(error);
  });
  return streamOf(capture, {
    close: () => window.shellApi.closeCapture(capture).catch(() => {}), // closed with the helper already
    failed: () => {},
  });
}

// One capture of the game window for the whole game panel, shared by its loops: each opened costs
// explorer a little that it never gives back (electron/game/capture-helper.ts), so swapping the panel's
// view mustn't open another. Each `open` hands out a stream of its own over the same capture
// (its own frame cap and timing); the capture closes when the last one does. After a whole-frame
// grab fails, the next `open` starts a new capture: the window was lost or closed.
export type CaptureShare = { open: (sourceId: string) => Promise<CaptureStream> };

type Shared = { sourceId: string; capture: Promise<number>; users: number; failed: boolean };

export function createCaptureShare(): CaptureShare {
  let current: Shared | null = null;
  const release = (entry: Shared) => {
    entry.users--;
    if (entry.users > 0) return;
    if (current === entry) current = null;
    entry.capture.then((capture) => window.shellApi.closeCapture(capture)).catch(() => {});
  };

  return {
    async open(sourceId) {
      if (!current || current.failed || current.sourceId !== sourceId) {
        // One still in use closes when its last stream does.
        current = {
          sourceId,
          capture: window.shellApi.openCapture(sourceId),
          users: 0,
          failed: false,
        };
      }
      const entry = current;
      entry.users++;
      let capture: number;
      try {
        capture = await entry.capture;
      } catch (error) {
        entry.failed = true;
        release(entry);
        throw fromMain(error);
      }
      let closed = false;
      return streamOf(capture, {
        close: () => {
          if (closed) return;
          closed = true;
          release(entry);
        },
        failed: () => {
          entry.failed = true;
        },
      });
    },
  };
}

// A stream over an open capture. `failed`: a whole-frame grab failed (an area outside the window
// doesn't count).
function streamOf(
  capture: number,
  owner: { close: () => void; failed: () => void },
): CaptureStream {
  let lastFrameAt = Date.now();
  let lastGrabAt = 0;
  let maxFps: number | null = null;

  return {
    async grab(area = null) {
      const frame = await window.shellApi.grabCapture(capture, area).catch((error: unknown) => {
        if (!area) owner.failed();
        throw fromMain(error);
      });
      if (area && (frame.width !== area.width || frame.height !== area.height)) {
        throw new Error('The capture helper sent another size than the area asked for.');
      }
      lastGrabAt = Date.now();
      lastFrameAt = lastGrabAt - frame.ageMs;
      const { buffer, byteOffset, byteLength } = frame.pixels;
      return {
        capturedAt: new Date(lastGrabAt),
        ageMs: frame.ageMs,
        helperMs: frame.helperMs,
        area,
        pixels: new ImageData(
          new Uint8ClampedArray(buffer, byteOffset, byteLength),
          frame.width,
          frame.height,
        ),
      };
    },
    async nextFrame() {
      // Capped: no new frame sooner than the cap allows after the last grab.
      if (maxFps !== null) {
        const early = 1000 / maxFps - (Date.now() - lastGrabAt);
        if (early > 0) await sleep(early);
      }
      await window.shellApi.waitForFrame(capture, FRAME_WAIT_MS).catch(() => false);
    },
    lastFrameAt: () => lastFrameAt,
    setMaxFrameRate(fps) {
      maxFps = fps;
      return Promise.resolve();
    },
    close: owner.close,
  };
}

// One frame as a PNG, for setup to show and draw on.
export async function captureFrame(sourceId: string): Promise<CaptureFrame> {
  const capture = await openCapture(sourceId);
  try {
    const { capturedAt, pixels } = await capture.grab();
    return {
      sourceId,
      width: pixels.width,
      height: pixels.height,
      capturedAt,
      image: toDataUrl(pixels),
    };
  } finally {
    capture.close();
  }
}
