import type { Point } from '../../shared/types';
import type { Pixels } from './place-reading';

// The scrollbar beside a grid, and how far it has scrolled. Measured on kept frames, 2026-11-18
// (test/fixtures/inventory, the *-scroll-* crops).
//
// A tab that fits on one screen has grey arrows and no handle. One that doesn't has blue arrows
// and a blue handle, always 25 px tall, whose top moves over the same distance whatever the tab's
// length: in storage 152 px, which is 38 a row for its 10 rows, and all 152 for the one row of an
// Etc tab of 7. So the handle says how far down you are as a fraction, not in rows. How many rows
// there are to scroll is learnt from the first step seen (learnScrollRows).

// Where a grid's bar is, from its window's top-left corner: the column through the arrows and the
// handle, the up arrow's top, the handle's top while it's at the top, and how far it moves from
// there to the bottom (the inventory window's bar is 1 px shorter than storage's two).
export type Bar = { x: number; arrowTop: number; handleTop: number; travel: number };

const HANDLE_HEIGHT = 25;
const ARROW_HEIGHT = 9;
const HALF_WIDTH = 2; // the column, and 2 px either side: a stream frame shifts things a little
const BAND = HALF_WIDTH * 2 + 1;
// Handle positions are whole pixels, so a row's position is up to this far from where its share
// of the travel puts it.
export const SNAP = 3;

// Where the handle is, and how far it can go.
export type Handle = { position: number; travel: number };

export type ScrollState =
  | { kind: 'fixed' } // grey arrows: the tab fits, slot numbers are positions
  | ({ kind: 'at' } & Handle) // the handle's top, 0 to `travel` px below its top position
  | { kind: 'hidden' }; // blue arrows but no handle to see: the cursor or something else on it

function isBlue({ width, height, data }: Pixels, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const i = (y * width + x) * 4;
  return data[i + 2] > data[i] + 25 && data[i + 2] > 120;
}

// How many pixels of the band across the column are blue on line y.
function blueAcross(frame: Pixels, x: number, y: number): number {
  let blue = 0;
  for (let dx = -HALF_WIDTH; dx <= HALF_WIDTH; dx++) if (isBlue(frame, x + dx, y)) blue++;
  return blue;
}

export function readScrollbar(frame: Pixels, windowAt: Point, bar: Bar): ScrollState {
  const x = windowAt.x + bar.x;
  let arrow = 0;
  for (let y = 0; y < ARROW_HEIGHT; y++) {
    arrow += blueAcross(frame, x, windowAt.y + bar.arrowTop + y);
  }
  if (arrow < (ARROW_HEIGHT * BAND) / 2) return { kind: 'fixed' };

  // The 25 lines with the most blue are the handle. Each line's count, then a sliding sum.
  const top = windowAt.y + bar.handleTop;
  const lines = Array.from({ length: bar.travel + HANDLE_HEIGHT }, (_, i) =>
    blueAcross(frame, x, top + i),
  );
  let sum = lines.slice(0, HANDLE_HEIGHT).reduce((a, b) => a + b, 0);
  let best = sum;
  let position = 0;
  for (let p = 1; p <= bar.travel; p++) {
    sum += lines[p + HANDLE_HEIGHT - 1] - lines[p - 1];
    if (sum > best) [best, position] = [sum, p];
  }
  if (best < (HANDLE_HEIGHT * BAND) / 2) return { kind: 'hidden' };
  return { kind: 'at', position, travel: bar.travel };
}

// The rows scrolled past with the handle there, for a tab with `rows` to scroll, or null when that
// isn't one of the tab's steps: the tab has grown or shrunk, so `rows` is out of date.
export function rowsScrolled({ position, travel }: Handle, rows: number): number | null {
  const scrolled = Math.round((position * rows) / travel);
  return Math.abs(position - (scrolled * travel) / rows) <= SNAP ? scrolled : null;
}

// How many rows a tab has to scroll, when the handle is there `scrolled` rows down. Null when no
// number of rows puts it there.
export function rowsFrom(handle: Handle, scrolled: number): number | null {
  if (scrolled < 1 || handle.position <= SNAP) return null;
  const rows = Math.round((scrolled * handle.travel) / handle.position);
  return rowsScrolled(handle, rows) === scrolled ? rows : null;
}

// --- Learning how far a tab scrolls -------------------------------------------------------------

// A grid crop's slots (src/vision/grid-reader.ts): 5 across, 6 down, the first 1 px in from the crop.
const COLUMNS = 5;
const ROWS = 6;
const SLOT = { left: 1, pitchX: 36, pitchY: 34, width: 33, height: 31 };
// Two pictures of the same slot differ by at most this much per channel on average. A stream
// frame changes them a little from frame to frame; a capture helper frame not at all.
const SAME_SLOT = 8;
// A slot this even is empty: an empty slot matches any other, so it says nothing about the shift.
const EMPTY_SPREAD = 24;

function slotDifference(a: Pixels, rowA: number, b: Pixels, rowB: number, col: number): number {
  let total = 0;
  const x0 = SLOT.left + col * SLOT.pitchX;
  for (let y = 0; y < SLOT.height; y++) {
    const ia = ((rowA * SLOT.pitchY + y) * a.width + x0) * 4;
    const ib = ((rowB * SLOT.pitchY + y) * b.width + x0) * 4;
    for (let x = 0; x < SLOT.width * 4; x += 4) {
      total += Math.abs(a.data[ia + x] - b.data[ib + x]);
      total += Math.abs(a.data[ia + x + 1] - b.data[ib + x + 1]);
      total += Math.abs(a.data[ia + x + 2] - b.data[ib + x + 2]);
    }
  }
  return total / (SLOT.width * SLOT.height * 3);
}

function isEmpty(crop: Pixels, row: number, col: number): boolean {
  let low = 255;
  let high = 0;
  const x0 = SLOT.left + col * SLOT.pitchX;
  for (let y = 0; y < SLOT.height; y++) {
    const i = ((row * SLOT.pitchY + y) * crop.width + x0) * 4;
    for (let x = 0; x < SLOT.width * 4; x += 4) {
      const light = (crop.data[i + x] + crop.data[i + x + 1] + crop.data[i + x + 2]) / 3;
      low = Math.min(low, light);
      high = Math.max(high, light);
    }
  }
  return high - low < EMPTY_SPREAD;
}

// Whether `after` shows `before` moved up by `shift` rows: the slots both show must match, bar
// one (the cursor), and enough of them must hold something to tell.
function fitsShift(before: Pixels, after: Pixels, shift: number): boolean {
  let same = 0;
  let different = 0;
  for (let row = 0; row + shift < ROWS; row++) {
    for (let col = 0; col < COLUMNS; col++) {
      if (isEmpty(before, row + shift, col) && isEmpty(after, row, col)) continue;
      if (slotDifference(before, row + shift, after, row, col) <= SAME_SLOT) same++;
      else different++;
    }
  }
  return same >= 3 && different <= 1;
}

// How many rows the tab moved between two crops of its grid, down (positive) or up (negative),
// going by which way the handle moved. Null unless exactly one shift fits.
export function rowShift(before: Pixels, after: Pixels, down: boolean): number | null {
  const fits: number[] = [];
  for (let shift = 1; shift < ROWS; shift++) {
    const fit = down ? fitsShift(before, after, shift) : fitsShift(after, before, shift);
    if (fit) fits.push(down ? shift : -shift);
  }
  return fits.length === 1 ? fits[0] : null;
}

// How many rows the tab has to scroll, from two crops and where the handle was in each, or null
// when they don't tell: the handle barely moved, the grids don't line up, or the step it gives
// isn't a whole number of rows.
export function learnScrollRows(
  before: Handle & { crop: Pixels },
  after: Handle & { crop: Pixels },
): number | null {
  const moved = after.position - before.position;
  if (Math.abs(moved) <= SNAP) return null;
  const shift = rowShift(before.crop, after.crop, moved > 0);
  if (shift === null) return null;
  const rows = Math.round((shift * after.travel) / moved);
  if (rows < 1) return null;
  const fits = rowsScrolled(before, rows) !== null && rowsScrolled(after, rows) !== null;
  return fits ? rows : null;
}
