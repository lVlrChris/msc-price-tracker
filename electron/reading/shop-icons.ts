import { createHash } from 'node:crypto';
import type { Point, RgbaImage } from '../../shared/types.js';
import {
  BACKGROUND,
  MATCHED_AREA,
  matchSlot,
  type Candidate,
  type SlotMatch,
} from './icon-matching.js';
import { ICON, ROWS } from './shop-layout.js';

// Reads the icons on a shop's rows. Pure, so it's tested on the fixtures, and it runs in
// icon-worker.ts. A row not seen before took about 100 ms in a scan (2026-11-10); matchSlot's
// bounds make it about four times quicker.

// The column of icon cells, cut out of the shop: slot 0's matching window at its top left, the
// next row's ROWS.pitch below. Only this goes to the worker, not the whole shop.
const STRIP = {
  width: MATCHED_AREA.width,
  height: (ROWS.count - 1) * ROWS.pitch + MATCHED_AREA.height,
};

export function iconStrip(frame: RgbaImage, origin: Point): RgbaImage | null {
  const left = origin.x + ICON.x;
  const top = origin.y + ICON.y;
  if (
    left < 0 ||
    top < 0 ||
    left + STRIP.width > frame.width ||
    top + STRIP.height > frame.height
  ) {
    return null;
  }
  const data = new Uint8Array(STRIP.width * STRIP.height * 4);
  for (let y = 0; y < STRIP.height; y++) {
    const start = ((top + y) * frame.width + left) * 4;
    data.set(frame.data.subarray(start, start + STRIP.width * 4), y * STRIP.width * 4);
  }
  return { width: STRIP.width, height: STRIP.height, data };
}

// A sold-out row draws its icon faded towards white: each channel becomes about 0.26 × itself
// + 188, the same on every sold row. Fitted on the 17 sold fixture rows with a known item, to
// within 0.6 to 3 levels a channel. Undone, every one of them matched its item (scores 3.0 to
// 7.3), so the usual cut-off holds.
const FADE = { scale: [0.257, 0.258, 0.254], offset: [187.9, 188.6, 187.5] };
const FADED_BACKGROUND = BACKGROUND.map((value, c) => value * FADE.scale[c] + FADE.offset[c]);
const NEAR = 6; // the stream shifts flat colours a little

// Whether more of the cell is the faded background (about 245, 246, 241) than the plain one.
// Every icon leaves some background showing, and a sold row's cell is all faded.
function isFaded(cell: RgbaImage): boolean {
  const near = (i: number, colour: number[]) =>
    colour.every((value, c) => Math.abs(cell.data[i + c] - value) <= NEAR);
  let faded = 0;
  let plain = 0;
  for (let i = 0; i < cell.data.length; i += 4) {
    if (near(i, FADED_BACKGROUND)) faded++;
    else if (near(i, BACKGROUND)) plain++;
  }
  return faded > plain;
}

// One row's cell as the matcher should see it: as drawn, or with a sold row's fade undone.
export function cellToMatch(strip: RgbaImage, top: number): RgbaImage {
  const { width, height } = MATCHED_AREA;
  const start = top * strip.width * 4;
  const cell = { width, height, data: strip.data.slice(start, start + width * height * 4) };
  if (!isFaded(cell)) return cell;
  for (let i = 0; i < cell.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const value = (cell.data[i + c] - FADE.offset[c]) / FADE.scale[c];
      cell.data[i + c] = Math.max(0, Math.min(255, Math.round(value)));
    }
  }
  return cell;
}

// The items an icon could be. Empty for an empty or unknown cell: a cursor, a tooltip's edge,
// or an item without an icon.
export function iconIds(match: SlotMatch): number[] {
  if (match.kind === 'item') return [match.item.id];
  if (match.kind === 'shared') return match.items.map((item) => item.id);
  return [];
}

// A row's name picks among its icon's items, so close calls stay in as candidates instead of
// the matcher choosing. The tightest right-against-wrong margins measured are 1.45× (Purple
// against Blue Jewelry Boots) and 1.5× (Bronze against Iron Arrows); in a live scan Emerald
// Staff even lost to Sapphire Staff, the same shape in another colour.
const CLOSE_CALL = 2;

// By the cell's pixels: scrolling moves rows by whole slots, so most cells were read before.
// Bounded, like the slot cache, because the cursor passing over rows makes cells seen once.
export type ShopIconCache = Map<string, number[]>;
const CACHE_LIMIT = 2000;

function cellKey(strip: RgbaImage, top: number): string {
  const hash = createHash('sha1');
  for (let y = top; y < top + MATCHED_AREA.height; y++) {
    const start = y * strip.width * 4;
    hash.update(strip.data.subarray(start, start + MATCHED_AREA.width * 4));
  }
  return hash.digest('hex');
}

export function readShopIcons(
  strip: RgbaImage,
  slots: number[],
  candidates: Candidate[],
  cache: ShopIconCache,
): Map<number, number[]> {
  const found = new Map<number, number[]>();
  for (const slot of slots) {
    const top = slot * ROWS.pitch;
    const key = cellKey(strip, top);
    let ids = cache.get(key);
    if (!ids) {
      ids = iconIds(matchSlot(cellToMatch(strip, top), 0, 0, candidates, CLOSE_CALL));
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
      cache.set(key, ids);
    }
    found.set(slot, ids);
  }
  return found;
}
