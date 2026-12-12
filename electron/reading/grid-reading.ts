import { createHash } from 'node:crypto';
import type { RgbaImage } from '../../shared/types.js';
import { readNumber, SLOT_NUMBER, STORAGE_NUMBER } from './digits.js';
import { matchSlot, SLOT, type Candidate } from './icon-matching.js';
import type { SlotReading } from './inventory-slots.js';

// Reads slots out of a crop of one grid. Pure, so it's tested on the fixtures, and it runs in
// icon-worker.ts because matching takes long enough to freeze a window.

export const COLUMNS = 5;
export const SLOTS = 30;
// The crop starts this far left of the first slot: a number starts 1 px outside its slot.
export const CROP_LEFT = 2;

// The part of a slot that identifies what's in it, number included: a stack that changes size
// might be another stack, so a name from a tooltip shouldn't carry over.
const KEY_WIDTH = 33;
const KEY_HEIGHT = 31;

export const slotCorner = (slot: number) => ({
  x: CROP_LEFT + (slot % COLUMNS) * SLOT.pitchX,
  y: Math.floor(slot / COLUMNS) * SLOT.pitchY,
});

function pixelsKey(image: RgbaImage, x: number, y: number): string {
  const hash = createHash('sha1');
  for (let row = y; row < Math.min(y + KEY_HEIGHT, image.height); row++) {
    const start = (row * image.width + x - 1) * 4;
    hash.update(image.data.subarray(start, start + KEY_WIDTH * 4));
  }
  return hash.digest('hex');
}

// One slot's picture, for checking a match by eye.
export function slotPicture(image: RgbaImage, slot: number): RgbaImage {
  const { x, y } = slotCorner(slot);
  const width = Math.min(KEY_WIDTH, image.width - x + 1);
  const height = Math.min(KEY_HEIGHT, image.height - y);
  const data = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const start = ((y + row) * image.width + x - 1) * 4;
    data.set(image.data.subarray(start, start + width * 4), row * width * 4);
  }
  return { width, height, data };
}

// A slot's reading depends only on its pixels, so an unchanged slot costs a lookup. Bounded,
// because the cursor passing over slots makes pictures nobody sees twice.
export type ReadingCache = Map<string, SlotReading>;
const CACHE_LIMIT = 4000;

export type GridRequest = {
  image: RgbaImage;
  slots: number[];
  // Storage's own grid draws its numbers 1 px higher.
  storageNumbers: boolean;
  candidates: Candidate[];
  cacheScope: string; // a tab's candidates differ, so the same pixels can read differently
};

export function readGridSlots(
  { image, slots, storageNumbers, candidates, cacheScope }: GridRequest,
  cache: ReadingCache,
): Map<number, SlotReading> {
  const start = storageNumbers ? STORAGE_NUMBER : SLOT_NUMBER;
  const readings = new Map<number, SlotReading>();
  for (const slot of slots) {
    const { x, y } = slotCorner(slot);
    const key = pixelsKey(image, x, y);
    const cacheKey = `${cacheScope}:${key}`;
    let reading = cache.get(cacheKey);
    if (!reading) {
      const match = matchSlot(image, x, y, candidates);
      const quantity = match.kind === 'empty' ? null : readNumber(image, x + start.x, y + start.y);
      reading = { match, quantity, pixelsKey: key };
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
      cache.set(cacheKey, reading);
    }
    readings.set(slot, reading);
  }
  return readings;
}
