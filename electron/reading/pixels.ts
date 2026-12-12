// Checks on raw pixels. No Electron imports, so tests can run them on saved frames.
import type { Point, Region } from '../../shared/types.js';
import { nameLine, ROWS, TOOLTIP, type TooltipBox } from './shop-layout.js';

// A whole frame: 4 bytes per pixel in B, G, R, A order, which is what Electron's
// NativeImage.toBitmap() gives on Windows.
export type Bitmap = { width: number; height: number; data: Uint8Array };

type Rgb = [number, number, number];
type Line = { y: number; colors: Rgb[] }; // a clean line is entirely one of these colours

// Lines that look the same in every clean row, relative to the button image. A tooltip
// or the game's cursor over a row changes some of their pixels. Checked from 3 px
// inside both ends, where the lines have their own corner colours.
// Each line's colour is listed twice where they differ: as the capture helper sees it (the
// game's own colours), then as the old video stream did. The stream blurred colour on thin
// lines, so a 1 px blue line came out greyer; the fixtures cut from stream frames still have that.
const LINE_X_FROM = -93;
const LINE_X_TO = 58;
const LINE_TOLERANCE = 10;
export const LIST_TOP: Line = {
  y: 93,
  colors: [
    [122, 123, 123],
    [122, 123, 118],
  ],
};
export const LIST_BOTTOM: Line = {
  y: 339,
  colors: [
    [91, 123, 158],
    [104, 121, 137],
  ],
};
// White normally; orange when you've clicked (selected) the row.
const underline = (slot: number): Line => ({
  y: 114 + slot * ROWS.pitch,
  colors: [
    [255, 255, 255],
    [249, 255, 255],
    [228, 155, 45],
  ],
});
const separatorBelow = (slot: number): Line => ({
  y: 134 + slot * ROWS.pitch,
  colors: [
    [147, 167, 189],
    [157, 166, 173],
  ],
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

// Hover tooltips are a navy box, slightly see-through, so the fill's colour depends on
// what's underneath: (82, 86, 130) over white, (54, 60, 104) over a row's separator,
// (76, 55, 69) over an orange selected row, (33, 29, 61) over the game world.
//
// Finding the box: a long run of clearly blue fill (blue well above red and green).
// Nothing in the shop is that blue over 80 px, but the fill is wherever it's over the
// chat or a plain row, and the box is always wider than that.
const isTooltipBlue = (r: number, g: number, b: number) => b - r >= 35 && b - g >= 35 && r <= 120;
// Finding its edges: anything dark and not reddish, which includes the fill over an
// orange row. Too loose to search with, fine for walking along a line inside the box.
const isTooltipDark = (r: number, g: number, b: number) => Math.max(r, g, b) <= 140 && b >= r - 15;
// The box's border is a dark, a light and a dark line. The light one is the only thing
// this bright on the edge lines, so it marks the edge even where dark text outside the
// box (a row's name, the fee notice) would carry the walk on past it.
const isTooltipBorderLight = (r: number, g: number, b: number) => Math.min(r, g, b) >= 190;
const TOOLTIP_MIN_RUN = 80;
// Faint text under the box shows through, breaking the fill for a few px; so does the
// cursor's outline.
const TOOLTIP_GAP = 4;
// Lines between the title and the item's picture: plain fill, below the cursor and
// below the title's descenders ("y", "(+5)"), which reach 23 px into the box.
const TOOLTIP_EDGE_LINES = [24, 25, 26];

type Test = (r: number, g: number, b: number) => boolean;

function pixelIs(bitmap: Bitmap, x: number, y: number, test: Test): boolean {
  const i = (y * bitmap.width + x) * 4;
  return test(bitmap.data[i + 2], bitmap.data[i + 1], bitmap.data[i]);
}

// Where a run of at least TOOLTIP_MIN_RUN px starts on this line, or null. Only runs
// starting at or before maxStart count.
function blueRunStart(bitmap: Bitmap, y: number, fromX: number, maxStart: number): number | null {
  let start = -1;
  let last = -1;
  for (let x = Math.max(0, fromX); x < bitmap.width; x++) {
    if (!pixelIs(bitmap, x, y, isTooltipBlue)) continue;
    if (start < 0 || x - last > TOOLTIP_GAP) {
      if (x > maxStart) return null;
      start = x;
    }
    last = x;
    if (last - start + 1 >= TOOLTIP_MIN_RUN) return start;
  }
  return null;
}

// From x, how far the box goes in one direction (-1 left, +1 right) along line y: its
// outer dark border line, just past the light one.
function walkToEdge(bitmap: Bitmap, x: number, y: number, step: -1 | 1): number {
  let edge = x;
  let gap = 0;
  for (let at = x; at >= 0 && at < bitmap.width; at += step) {
    if (pixelIs(bitmap, at, y, isTooltipBorderLight)) {
      const outer = at + step;
      return outer >= 0 && outer < bitmap.width ? outer : at;
    }
    if (pixelIs(bitmap, at, y, isTooltipDark)) {
      edge = at;
      gap = 0;
    } else if (++gap > TOOLTIP_GAP) {
      break;
    }
  }
  return edge;
}

// The tooltip of a hovered row, or null. The cursor sits on the box's top-left corner,
// so the run found on the top line can start a bit right of the box: the edges are
// found lower down, below the cursor.
export function findTooltip(bitmap: Bitmap, origin: Point): TooltipBox | null {
  const fromX = origin.x + TOOLTIP.listLeft;
  const maxStart = origin.x + TOOLTIP.maxLeft;
  const firstY = origin.y + TOOLTIP.rowsTop + TOOLTIP.minBelowRow;
  const lastY = origin.y + TOOLTIP.rowsTop + (ROWS.count - 1) * ROWS.pitch + TOOLTIP.maxBelowRow;

  for (let y = firstY; y <= lastY && y < bitmap.height; y++) {
    const start = blueRunStart(bitmap, y, fromX, maxStart);
    // The line below too: the box is dozens of px tall, and the list's 1 px bottom line is just
    // as blue in the game's own colours (91, 123, 158).
    if (start === null || blueRunStart(bitmap, y + 1, fromX, maxStart) === null) continue;

    // Narrowest over a few lines: one of them can run into a dark line outside the box.
    let left = -Infinity;
    let right = Infinity;
    for (const dy of TOOLTIP_EDGE_LINES) {
      const lineY = Math.min(y + dy, bitmap.height - 1);
      left = Math.max(left, walkToEdge(bitmap, start, lineY, -1));
      right = Math.min(right, walkToEdge(bitmap, start, lineY, 1));
    }
    return { x: left - origin.x, y: y - origin.y, width: right - left + 1 };
  }
  return null;
}
