import type { CaptureFrame } from '../shared/types';
import { toDataUrl } from './image';

// Chromium-only constraint for capturing a specific window. It isn't part of the
// web standard, so TypeScript's DOM types don't know about it.
type DesktopCaptureConstraints = {
  audio: false;
  video: { mandatory: { chromeMediaSource: 'desktop'; chromeMediaSourceId: string } };
};

// The window's latest frame as raw pixels. Scanning works on these directly: encoding
// a PNG of the whole window took longer than reading the shop.
export type PixelFrame = {
  capturedAt: Date;
  pixels: ImageData;
};

export type CaptureStream = {
  grab: () => Promise<PixelFrame>;
  // Resolves when the window sends its next frame. A minimised window sends none, so
  // never wait for this without a timeout.
  nextFrame: () => Promise<void>;
  // When the window last sent a new frame. A minimised window stops sending them.
  lastFrameAt: () => number;
  // Fewer frames a second (null: back to full speed), without reopening the stream.
  setMaxFrameRate: (fps: number | null) => Promise<void>;
  close: () => void;
};

// Each frame Windows captures costs explorer.exe about 3 KB that it never gives back, whether or
// not the page reads it (measured 2026-11-09). A few hours at full speed leaves explorer so large
// that ordinary window changes set its shell thread spinning: the Start menu and taskbar stop
// answering. Capturing slowly while the game isn't in front keeps most of that away.
// Chromium's own limit for desktop capture, which is what "full speed" means here. Clearing the
// constraints doesn't bring it back after a lower cap; asking for this does.
const FULL_SPEED_FPS = 30;

// A window that hasn't shown a single frame by now (e.g. minimised at the start) won't.
const FIRST_FRAME_TIMEOUT_MS = 5000;

// Opens a live video stream of one window. Grabbing frames from an open stream is
// fast; opening the stream is the slow part, so scan mode keeps it open.
export async function openCapture(sourceId: string): Promise<CaptureStream> {
  const constraints: DesktopCaptureConstraints = {
    audio: false,
    video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId } },
  };
  const stream = await navigator.mediaDevices.getUserMedia(constraints as MediaStreamConstraints);
  const track = stream.getVideoTracks()[0];

  const video = document.createElement('video');
  video.srcObject = stream;
  video.muted = true;
  await video.play();

  const canvas = document.createElement('canvas');
  // Pixels are read back after every draw. This keeps the canvas in ordinary memory
  // instead of on the graphics card, which makes reading back much cheaper.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  // Note the time of every new frame the window sends.
  let lastFrameAt = Date.now();
  let closed = false;
  const watchFrames = () => {
    if (closed) return;
    video.requestVideoFrameCallback(() => {
      lastFrameAt = Date.now();
      watchFrames();
    });
  };
  watchFrames();

  return {
    async grab() {
      if (track.readyState === 'ended') {
        throw new Error('The captured window was closed.');
      }
      // Only the very first grab waits for a frame; after that the video always
      // holds the latest one. (Waiting for a *new* frame could hang when nothing moves.)
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error('The window shows nothing. Is it minimised?')),
            FIRST_FRAME_TIMEOUT_MS,
          );
          video.requestVideoFrameCallback(() => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
      // Setting a canvas's size throws its memory away, even for the same size: only on a change.
      if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
      if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0);
      return {
        capturedAt: new Date(),
        pixels: ctx.getImageData(0, 0, canvas.width, canvas.height),
      };
    },
    nextFrame: () =>
      new Promise<void>((resolve) => video.requestVideoFrameCallback(() => resolve())),
    lastFrameAt: () => lastFrameAt,
    setMaxFrameRate: (fps) => track.applyConstraints({ frameRate: { max: fps ?? FULL_SPEED_FPS } }),
    close() {
      closed = true;
      // Stopping the tracks ends the capture; otherwise Windows keeps recording the window.
      stream.getTracks().forEach((t) => t.stop());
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
