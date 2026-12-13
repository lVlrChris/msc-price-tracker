import type { FrameMoment, KeptFrame, RgbaImage } from '../../shared/types';
import { hashPixels, toRgbaImage } from '../vision/image';

// Keeps a whole frame now and then for test data (Settings → Collect test frames): when the scan
// sees a moment worth testing, like the channel list opening. Each kind of moment is kept at most
// once every COOLDOWN_MS, so an hour in one shop gives a handful of frames, not thousands.
export const COOLDOWN_MS = 5 * 60 * 1000;
// Scroll steps are kept one after another, to measure the scrollbar at each one. Short enough for
// a pause at each step, long enough that a quick spin of the wheel doesn't keep every frame.
export const SCROLL_COOLDOWN_MS = 1000;

// A missed hover is kept more often: each one may fail for its own reason, and the ones to look
// at are the ones you just saw in the selling view.
export const MISSED_COOLDOWN_MS = 10 * 1000;

const cooldown = (moment: FrameMoment) =>
  moment === 'inventory-scroll'
    ? SCROLL_COOLDOWN_MS
    : moment === 'slot-missed'
      ? MISSED_COOLDOWN_MS
      : COOLDOWN_MS;

export type FrameKeeperIo = {
  hash: (frame: ImageData) => Promise<string>;
  keep: (image: RgbaImage, frame: KeptFrame) => Promise<void>;
  now: () => number;
};

const GAME: FrameKeeperIo = {
  hash: hashPixels,
  keep: (image, frame) => window.shellApi.keepFrame(image, frame),
  now: Date.now,
};

export type FrameKeeper = {
  // Keeps the frame if one of its moments is due, and resolves with the moments it was kept for
  // (none if it wasn't). `describe` is only called then, at once, before anything else changes.
  offer: (
    frame: ImageData,
    moments: FrameMoment[],
    describe: () => Omit<KeptFrame, 'moments'>,
  ) => Promise<FrameMoment[]>;
};

export function createFrameKeeper(io: FrameKeeperIo = GAME): FrameKeeper {
  const lastKept = new Map<FrameMoment, number>();
  const kept = new Set<string>(); // the hashes of frames already kept: a paused game repeats one
  let busy = false;

  return {
    async offer(frame, moments, describe) {
      const now = io.now();
      const due = [...new Set(moments)].filter(
        (moment) => now - (lastKept.get(moment) ?? -Infinity) >= cooldown(moment),
      );
      // One at a time: a frame is a few MB to send, and nothing here is worth a queue.
      if (due.length === 0 || busy) return [];
      const details = describe();
      busy = true;
      try {
        const hash = await io.hash(frame);
        if (kept.has(hash)) return [];
        kept.add(hash);
        // Before saving, so a failing save isn't retried on every frame.
        for (const moment of due) lastKept.set(moment, now);
        await io.keep(toRgbaImage(frame), { ...details, moments: due });
        return due;
      } finally {
        busy = false;
      }
    },
  };
}
