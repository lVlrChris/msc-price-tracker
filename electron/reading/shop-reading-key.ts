import { createHash } from 'node:crypto';
import type { Point, Region } from '../../shared/types.js';
import { MATCHED_AREA } from './icon-matching.js';
import { findTooltip, rowIsCovered, type Bitmap } from './pixels.js';
import {
  ICON,
  nameLine,
  priceLine,
  ROWS,
  SELLER,
  TITLE,
  tooltipSlots,
  tooltipTitle,
} from './shop-layout.js';

// Everything a shop reading (ocr.ts readShop and the row icons) depends on, as one string: which
// rows are covered, where a row's tooltip is, and the exact pixels of every line and icon cell it
// would read. Two looks with the same key read the same, so the second needn't be read at all.
// Pixels outside these don't count: something in the shop's window changes on every frame
// (308 of 382 reads found nothing new, 2026-11-11), and comparing all of it made each frame a read.
//
// Must follow readShop: a pixel it starts reading that isn't here would be missed when only it
// changes. Pure, so it's tested on the fixtures.

// Adds a region's pixels, as far as it's inside the frame, and its place.
function addRegion(hash: ReturnType<typeof createHash>, bitmap: Bitmap, region: Region) {
  const left = Math.max(0, region.x);
  const right = Math.min(bitmap.width, region.x + region.width);
  const top = Math.max(0, region.y);
  const bottom = Math.min(bitmap.height, region.y + region.height);
  hash.update(`${left},${top},${right},${bottom};`);
  if (left >= right) return;
  for (let y = top; y < bottom; y++) {
    const start = (y * bitmap.width + left) * 4;
    hash.update(bitmap.data.subarray(start, start + (right - left) * 4));
  }
}

const at = (origin: Point, region: Region): Region => ({
  ...region,
  x: origin.x + region.x,
  y: origin.y + region.y,
});

export function shopReadingKey(bitmap: Bitmap, origin: Point): string {
  const hash = createHash('sha1');
  hash.update(`${bitmap.width}x${bitmap.height}@${origin.x},${origin.y};`);
  addRegion(hash, bitmap, at(origin, TITLE));
  addRegion(hash, bitmap, at(origin, SELLER));

  const covered: number[] = [];
  for (let slot = 0; slot < ROWS.count; slot++) {
    if (rowIsCovered(bitmap, origin, slot)) {
      covered.push(slot);
      continue; // a covered row isn't read
    }
    // Its name (also what says it's sold out), its price and its icon.
    addRegion(hash, bitmap, at(origin, nameLine(slot)));
    addRegion(hash, bitmap, at(origin, priceLine(slot)));
    const icon = { x: ICON.x, y: ICON.y + slot * ROWS.pitch, ...MATCHED_AREA };
    addRegion(hash, bitmap, at(origin, icon));
  }
  hash.update(`covered ${covered.join(',')};`);

  const box = findTooltip(bitmap, origin);
  if (box) {
    hash.update(`tooltip ${box.x},${box.y},${box.width} ${tooltipSlots(box).join(',')};`);
    addRegion(hash, bitmap, at(origin, tooltipTitle(box)));
  }
  return hash.digest('hex');
}
