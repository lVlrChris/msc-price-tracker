import type { CaptureFrame } from '../shared/types';
import { toDataUrl } from './image';

// The window's latest frame as raw pixels. Scanning works on these directly: encoding
// a PNG of the whole window took longer than reading the shop.
export type PixelFrame = {
  capturedAt: Date;
  pixels: ImageData;
};

export type CaptureStream = {
  grab: () => Promise<PixelFrame>;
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
// (electron/capture-helper.ts): Chromium's own window capture leaks memory in explorer.exe on
// Windows 10. Opening is the slow part, so scan mode keeps the capture open and grabs from it.
export async function openCapture(sourceId: string): Promise<CaptureStream> {
  const capture = await window.shellApi.openCapture(sourceId).catch((error: unknown) => {
    throw fromMain(error);
  });
  let lastFrameAt = Date.now();
  let lastGrabAt = 0;
  let maxFps: number | null = null;

  return {
    async grab() {
      const frame = await window.shellApi.grabCapture(capture).catch((error: unknown) => {
        throw fromMain(error);
      });
      lastGrabAt = Date.now();
      lastFrameAt = lastGrabAt - frame.ageMs;
      const { buffer, byteOffset, byteLength } = frame.pixels;
      return {
        capturedAt: new Date(lastGrabAt),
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
    close() {
      window.shellApi.closeCapture(capture).catch(() => {}); // closed with the helper already
    },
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
