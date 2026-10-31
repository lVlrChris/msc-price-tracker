// Checks on raw pixels. No Electron imports, so tests can run them on saved frames.
import type { Point, Region } from '../shared/types.js';
import { nameLine, ROWS } from './shop-layout.js';

// A whole frame: 4 bytes per pixel in B, G, R, A order, which is what Electron's
// NativeImage.toBitmap() gives on Windows.
export type Bitmap = { width: number; height: number; data: Uint8Array };

type Rgb = [number, number, number];
type Line = { y: number; colors: Rgb[] }; // a clean line is entirely one of these colours

// Lines that look the same in every clean row, relative to the button image. A tooltip
// or the game's cursor over a row changes some of their pixels. Checked from 3 px
// inside both ends, where the lines have their own corner colours.
const LINE_X_FROM = -93;
const LINE_X_TO = 58;
const LINE_TOLERANCE = 10;
export const LIST_TOP: Line = { y: 93, colors: [[122, 123, 118]] };
export const LIST_BOTTOM: Line = { y: 339, colors: [[104, 121, 137]] };
// White normally; orange when you've clicked (selected) the row.
const underline = (slot: number): Line => ({
  y: 114 + slot * ROWS.pitch,
  colors: [[249, 255, 255], [228, 155, 45]],
});
const separatorBelow = (slot: number): Line => ({
  y: 134 + slot * ROWS.pitch,
  colors: [[157, 166, 173]],
});

// Normal item names are black (darkest pixel ~1); sold-out names are grey (~187).
const SOLD_OUT_MIN_DARKNESS = 100;

function lineIsClean(bitmap: Bitmap, origin: Point, line: Line): boolean {
  const { data, width } = bitmap;
  const y = origin.y + line.y;
  const matches = (i: number, [r, g, b]: Rgb) =>
    Math.abs(data[i + 2] - r) <= LINE_TOLERANCE &&
    Math.abs(data[i + 1] - g) <= LINE_TOLERANCE &&
    Math.abs(data[i] - b) <= LINE_TOLERANCE;
  for (let x = origin.x + LINE_X_FROM; x <= origin.x + LINE_X_TO; x++) {
    const i = (y * width + x) * 4;
    if (!line.colors.some((color) => matches(i, color))) return false;
  }
  return true;
}

// A tooltip's edge can fall between two lines, so check the lines above, inside and
// below the row: if anything covers part of the row, at least one of them changes.
export function rowIsCovered(bitmap: Bitmap, origin: Point, slot: number): boolean {
  const above = slot === 0 ? LIST_TOP : separatorBelow(slot - 1);
  const below = slot === ROWS.count - 1 ? LIST_BOTTOM : separatorBelow(slot);
  return ![above, underline(slot), below].every((line) => lineIsClean(bitmap, origin, line));
}

function darkestPixel(bitmap: Bitmap, origin: Point, region: Region): number {
  const { data, width } = bitmap;
  let darkest = 255;
  for (let y = origin.y + region.y; y < origin.y + region.y + region.height; y++) {
    for (let x = origin.x + region.x; x < origin.x + region.x + region.width; x++) {
      const i = (y * width + x) * 4;
      darkest = Math.min(darkest, (data[i] + data[i + 1] + data[i + 2]) / 3);
    }
  }
  return darkest;
}

export function isSoldOut(bitmap: Bitmap, origin: Point, slot: number): boolean {
  return darkestPixel(bitmap, origin, nameLine(slot)) > SOLD_OUT_MIN_DARKNESS;
}
