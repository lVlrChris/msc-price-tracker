import type { QuickSlot, RgbaImage } from '../../shared/types.js';
import { readNumber } from './digits.js';
import type { Candidate } from './icon-matching.js';

// Reads one quick slot: the item in it and how many of it you have left. Pure, so it's tested on
// the fixtures, and it runs in icon-worker.ts.
//
// The icons and numbers are drawn as in the inventory, but on another background and with the slot's
// key over the top ("Ins", "Pdn"). So the part under the key and the number is left out, and the
// rest is compared pixel by pixel with each icon drawn on that background.

// A slot's picture as the panel cuts it out (src/vision/quick-slot-grid.ts), its border included.
export const QUICK_SLOT = { width: 35, height: 34 };
const MAX_PICTURES = 32; // the game shows 12 at most

export function isQuickSlotPictures(value: unknown): value is RgbaImage[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_PICTURES &&
    value.every(
      (picture: RgbaImage | null) =>
        picture?.width === QUICK_SLOT.width &&
        picture.height === QUICK_SLOT.height &&
        picture.data instanceof Uint8Array &&
        picture.data.length === QUICK_SLOT.width * QUICK_SLOT.height * 4,
    )
  );
}

// Where in it an inventory slot's inside corner would be: icons are placed from there.
const CORNER = { x: 2, y: 2 };
const NUMBER = { x: 1, y: 21, digitWidth: 8, height: 11 };
const KEY_BOTTOM = 16; // the key's name is above this row

type Colour = readonly [number, number, number];
const FILL: Colour = [248, 249, 250];
const FRAME: Colour = [121, 131, 150];
// The key's letters and their two-step outline.
const KEY_COLOURS: Colour[] = [
  [192, 201, 216],
  [255, 255, 255],
  [211, 212, 213],
];
const KEY_TOLERANCE = 3;

// One pixel can be off by this much at most in the average: something small in the way (a
// cursor's tip) mustn't count for more than the rest of the icon.
const MOST_OFF = 64;
// The right icon scored 5.2 at most and the next best one 20.7 at least (95 kept frames and a
// training run, 2026-12-20). An item that isn't on the item list scored 27 and 47.
const CUT_OFF = 10;

// The part compared: without the slot's outer ring, whose corners are rounded off.
const INSIDE = { left: 3, right: 31, top: 4, bottom: 30 };
// What an empty slot shows there: a light square, then the bottom of its grey frame.
const background = (y: number): Colour => (y < 28 ? FILL : FRAME);

// The pixels to compare, as [x, y, index in the picture]: inside the slot, not under the key or
// the number.
function comparedPixels({ width, data }: RgbaImage, digits: number): [number, number, number][] {
  const pixels: [number, number, number][] = [];
  const numberRight = NUMBER.x + digits * NUMBER.digitWidth + 1;
  for (let y = INSIDE.top; y < INSIDE.bottom; y++) {
    for (let x = INSIDE.left; x < INSIDE.right; x++) {
      const i = (y * width + x) * 4;
      const underNumber = x < numberRight && y >= NUMBER.y && y < NUMBER.y + NUMBER.height;
      const underKey =
        y < KEY_BOTTOM &&
        KEY_COLOURS.some((key) => key.every((v, c) => Math.abs(v - data[i + c]) <= KEY_TOLERANCE));
      if (!underNumber && !underKey) pixels.push([x, y, i]);
    }
  }
  return pixels;
}

// How far the slot is from showing `icon` with its top left at (left, top): 0 is exactly it.
// Infinity as soon as it can't beat `limit`.
function difference(
  slot: RgbaImage,
  pixels: [number, number, number][],
  icon: RgbaImage,
  left: number,
  top: number,
  limit: number,
): number {
  const stopAt = limit * pixels.length;
  let total = 0;
  for (const [x, y, i] of pixels) {
    const behind = background(y);
    const iconX = x - left;
    const iconY = y - top;
    const inside = iconX >= 0 && iconY >= 0 && iconX < icon.width && iconY < icon.height;
    const from = (iconY * icon.width + iconX) * 4;
    const alpha = inside ? icon.data[from + 3] / 255 : 0;
    let off = 0;
    for (let c = 0; c < 3; c++) {
      const want = alpha > 0 ? alpha * icon.data[from + c] + (1 - alpha) * behind[c] : behind[c];
      off += Math.abs(slot.data[i + c] - want);
    }
    total += Math.min(MOST_OFF, off / 3);
    if (total > stopAt) return Infinity;
  }
  return total / pixels.length;
}

// The items whose icon the slot shows, closest first with its score. Exported for the tests.
export function matchQuickSlot(slot: RgbaImage, digits: number, candidates: Candidate[]) {
  const pixels = comparedPixels(slot, digits);
  let best: { candidate: Candidate; score: number } | null = null;
  for (const candidate of candidates) {
    for (const { left, top } of candidate.placements) {
      const limit = best?.score ?? MOST_OFF;
      const score = difference(
        slot,
        pixels,
        candidate.image,
        left + CORNER.x,
        top + CORNER.y,
        limit,
      );
      if (score < limit) best = { candidate, score };
    }
  }
  return best;
}

// What's in a slot. `count` null: no number can be read, as for a skill, a chair, an empty slot, or
// one with the cursor over it. `items`: those with this icon, none when no icon fits.
export function readQuickSlot(slot: RgbaImage, candidates: Candidate[]): QuickSlot {
  const count = readNumber(slot, NUMBER.x, NUMBER.y);
  if (count === null) return { count: null, items: [] };
  const best = matchQuickSlot(slot, String(count).length, candidates);
  const items = best && best.score <= CUT_OFF ? best.candidate.items : [];
  return { count, items: items.map(({ id, name }) => ({ id, name })) };
}
