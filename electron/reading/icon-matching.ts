import { createHash } from 'node:crypto';
import type { RgbaImage } from '../../shared/types.js';

// Recognises the item in an inventory or storage slot from its icon alone. Pure: pixels in,
// an answer out. How it was worked out, with the measurements: docs/inventory-plan.md.
//
// The game reaches us as a video stream, which blurs colour along edges but keeps brightness
// sharp. So a slot can't equal an icon pixel for pixel: each candidate is drawn on the slot's
// background and scored, brightness pixel by pixel and colour in blocks large enough to
// survive the blur. Lower is closer.

export const SLOT = { pitchX: 36, pitchY: 34 }; // from one slot to the next, in both windows

const WIDTH = 31; // the slot's inside
const ROWS = 20; // only the rows above the quantity digits are compared
// What matchSlot reads, from the corner it's given: nothing outside this changes its answer.
export const MATCHED_AREA = { width: WIDTH, height: ROWS };
const ICON_BOTTOM = 31; // most icons end this far below the slot's top...
const BOTTOM_OFFSETS = [-2, -1, 0, 1]; // ...and a few sit a little off
const CENTRE_OFFSETS = [-1, 0, 1, 2];
export const BACKGROUND = [224, 223, 212]; // an empty slot's, and a shop row's icon cell
const BACKGROUND_TOLERANCE = 4; // the stream shifts flat colours a little
const EMPTY_SHARE = 0.97; // of the pixels: the rest can be a cursor's edge

// Real items scored 9.6 at most, things that aren't an icon 16.9 at least.
const CUT_OFF = 12;
const SHORTLIST = 12; // brightness alone picks these; colour decides among them
const BLOCK = 4;
// The corner a time-limited item's clock and the next arrows' blue border cover.
const CORNER = 12;

export type IconItem = { id: number; name: string; category: string };

// `shared`: several differently named items have exactly this icon (or, with a closeCall, icons
// too close to tell apart), so the slot alone can't say which one it is. `unknown`: nothing fits, which is a cursor, a selected slot or an item
// without an icon. Never a guess: a believable wrong item is worse than none.
export type SlotMatch =
  | { kind: 'empty' }
  | { kind: 'item'; item: IconItem; score: number }
  | { kind: 'shared'; items: IconItem[]; score: number }
  | { kind: 'unknown' };

type Planes = {
  red: Float32Array;
  green: Float32Array;
  blue: Float32Array;
  brightness: Float32Array;
};
// `coarse`, `fine`: the brightness added up per cell of COARSE and FINE, for quick bounds (see
// closest).
type Placement = {
  left: number;
  top: number;
  brightness: Float32Array;
  coarse: Float32Array;
  fine: Float32Array;
};

// One distinct icon, and every item that has it.
export type Candidate = { items: IconItem[]; image: RgbaImage; placements: Placement[] };

// The matched area cut into size × size cells, the last column and row narrower: every pixel
// in exactly one. Each cell is a list of pixel indexes.
type Grid = number[][];

function makeGrid(size: number): Grid {
  const grid: Grid = [];
  for (let top = 0; top < ROWS; top += size) {
    for (let start = 0; start < WIDTH; start += size) {
      const cell: number[] = [];
      for (let y = top; y < Math.min(top + size, ROWS); y++) {
        for (let x = start; x < Math.min(start + size, WIDTH); x++) cell.push(y * WIDTH + x);
      }
      grid.push(cell);
    }
  }
  return grid;
}

// 40 cells to rank every icon by, 160 to rule out most of the rest before comparing pixels.
const COARSE = makeGrid(BLOCK);
const FINE = makeGrid(2);

function sumsOver(grid: Grid, brightness: Float32Array): Float32Array {
  const sums = new Float32Array(grid.length);
  grid.forEach((cell, c) => {
    for (const i of cell) sums[c] += brightness[i];
  });
  return sums;
}

// The cells of `grid` a mask keeps. A cell partly left out would make the bounds wrong, so a mask
// may only leave out whole cells.
function cellsKept(grid: Grid, kept: Set<number>): number[] {
  const cells: number[] = [];
  grid.forEach((cell, c) => {
    const inside = cell.filter((i) => kept.has(i)).length;
    if (inside === cell.length) cells.push(c);
    else if (inside > 0) throw new Error('A mask must leave out whole cells.');
  });
  return cells;
}

// Which pixels count: a list of pixel indexes, and of colour blocks. `coarse`, `fine`: the cells
// of COARSE and FINE it keeps, which are exactly its pixels.
type Mask = { pixels: number[]; blocks: number[][]; coarse: number[]; fine: number[] };

function makeMask(left: (x: number, y: number) => boolean): Mask {
  const pixels: number[] = [];
  const blocks: number[][] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < WIDTH; x++) if (!left(x, y)) pixels.push(y * WIDTH + x);
  }
  for (let top = 0; top + BLOCK <= ROWS; top += BLOCK) {
    for (let start = 0; start + BLOCK <= WIDTH; start += BLOCK) {
      const block: number[] = [];
      let usable = true;
      for (let y = top; y < top + BLOCK; y++) {
        for (let x = start; x < start + BLOCK; x++) {
          if (left(x, y)) usable = false;
          block.push(y * WIDTH + x);
        }
      }
      if (usable) blocks.push(block);
    }
  }
  const kept = new Set(pixels);
  return { pixels, blocks, coarse: cellsKept(COARSE, kept), fine: cellsKept(FINE, kept) };
}

const WHOLE = makeMask(() => false);
const WITHOUT_CORNER = makeMask((x, y) => x < CORNER && y < CORNER);

const brightnessOf = (red: number, green: number, blue: number) =>
  0.299 * red + 0.587 * green + 0.114 * blue;

function emptyPlanes(): Planes {
  const size = WIDTH * ROWS;
  return {
    red: new Float32Array(size),
    green: new Float32Array(size),
    blue: new Float32Array(size),
    brightness: new Float32Array(size),
  };
}

function setPixel(planes: Planes, index: number, red: number, green: number, blue: number) {
  planes.red[index] = red;
  planes.green[index] = green;
  planes.blue[index] = blue;
  planes.brightness[index] = brightnessOf(red, green, blue);
}

// The icon as the game would show it in an empty slot. Icons are transparent PNGs.
function draw(icon: RgbaImage, left: number, top: number): Planes {
  const planes = emptyPlanes();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const iconX = x - left;
      const iconY = y - top;
      const inside = iconX >= 0 && iconY >= 0 && iconX < icon.width && iconY < icon.height;
      const i = (iconY * icon.width + iconX) * 4;
      const alpha = inside ? icon.data[i + 3] / 255 : 0;
      setPixel(
        planes,
        y * WIDTH + x,
        alpha * (icon.data[i] ?? 0) + (1 - alpha) * BACKGROUND[0],
        alpha * (icon.data[i + 1] ?? 0) + (1 - alpha) * BACKGROUND[1],
        alpha * (icon.data[i + 2] ?? 0) + (1 - alpha) * BACKGROUND[2],
      );
    }
  }
  return planes;
}

// Identifies an icon by its pixels. Fully transparent pixels can hold any colour, which mustn't
// make two identical icons look different.
function pixelKey(image: RgbaImage): string {
  const pixels = Buffer.from(image.data);
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
  }
  return createHash('sha1').update(`${image.width}x${image.height}`).update(pixels).digest('hex');
}

// Groups the icons by their pixels and works out where each could sit in a slot. Slow: do it
// once. Icons must be decoded pixels, not the files: maplestory.io adds a timestamp to those.
export function buildCandidates(icons: { item: IconItem; image: RgbaImage }[]): Candidate[] {
  const byPixels = new Map<string, Candidate>();
  for (const { item, image } of icons) {
    const key = pixelKey(image);
    const known = byPixels.get(key);
    if (known) {
      known.items.push(item);
      continue;
    }
    const centred = Math.floor((WIDTH - image.width) / 2);
    const placements = BOTTOM_OFFSETS.flatMap((down) =>
      CENTRE_OFFSETS.map((right) => {
        const left = centred + right;
        const top = ICON_BOTTOM + down - image.height;
        const { brightness } = draw(image, left, top);
        const coarse = sumsOver(COARSE, brightness);
        return { left, top, brightness, coarse, fine: sumsOver(FINE, brightness) };
      }),
    );
    byPixels.set(key, { items: [item], image, placements });
  }
  return [...byPixels.values()];
}

// Candidates for one inventory tab: an Etc slot only holds Etc items. A shared icon keeps
// only the items of that category, which can leave a single name.
export function forCategory(candidates: Candidate[], category: string): Candidate[] {
  return candidates.flatMap((candidate) => {
    const items = candidate.items.filter((item) => item.category === category);
    return items.length > 0 ? [{ ...candidate, items }] : [];
  });
}

function readSlot(frame: RgbaImage, slotX: number, slotY: number): Planes {
  const planes = emptyPlanes();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = ((slotY + y) * frame.width + slotX + x) * 4;
      setPixel(planes, y * WIDTH + x, frame.data[i], frame.data[i + 1], frame.data[i + 2]);
    }
  }
  return planes;
}

function isEmpty(slot: Planes): boolean {
  let background = 0;
  for (let i = 0; i < slot.red.length; i++) {
    const near =
      Math.abs(slot.red[i] - BACKGROUND[0]) < BACKGROUND_TOLERANCE &&
      Math.abs(slot.green[i] - BACKGROUND[1]) < BACKGROUND_TOLERANCE &&
      Math.abs(slot.blue[i] - BACKGROUND[2]) < BACKGROUND_TOLERANCE;
    if (near) background++;
  }
  return background > slot.red.length * EMPTY_SHARE;
}

// The mean brightness difference, or Infinity as soon as it can't beat `limit`.
function brightnessDifference(a: Float32Array, b: Float32Array, mask: Mask, limit: number): number {
  const stopAt = limit * mask.pixels.length;
  let total = 0;
  for (const i of mask.pixels) {
    total += Math.abs(a[i] - b[i]);
    if (total > stopAt) return Infinity;
  }
  return total / mask.pixels.length;
}

// Colour is what's left once brightness is taken out, averaged over each block.
function colourDifference(a: Planes, b: Planes, mask: Mask): number {
  let total = 0;
  for (const channel of ['red', 'green', 'blue'] as const) {
    for (const block of mask.blocks) {
      let sum = 0;
      for (const i of block) {
        sum += a[channel][i] - a.brightness[i] - (b[channel][i] - b.brightness[i]);
      }
      total += Math.abs(sum) / block.length;
    }
  }
  return total / (3 * mask.blocks.length);
}

// The lowest the brightness difference can be, from cell sums alone: a cell's sums differ by at
// most the sum of its pixels' differences (|a + b| <= |a| + |b|). The finer the cells, the
// closer to the real difference, and the more it costs: 40 or 160 numbers instead of 620 pixels.
// Infinity as soon as it's past `limit`, like brightnessDifference.
function lowest(
  slotSums: Float32Array,
  sums: Float32Array,
  cells: number[],
  pixels: number,
  limit: number,
): number {
  const stopAt = limit * pixels;
  let total = 0;
  for (const c of cells) {
    total += Math.abs(slotSums[c] - sums[c]);
    if (total > stopAt) return Infinity;
  }
  return total / pixels;
}

// The sums are 32-bit floats, a little off the exact pixels: a bound only rules a candidate out
// when it's beyond the line by more than that.
const BOUND_SLACK = 0.01;

type Ranked = { index: number; candidate: Candidate; placement: Placement; difference: number };

// The SHORTLIST candidates closest by brightness, then by score. The same answer as comparing
// every candidate pixel by pixel, without doing it: candidates go in the order of their coarse
// bound, and once that is worse than the shortlist's last, no candidate after it can get in. A
// placement whose fine bound can't get in either isn't compared. Ties go to the candidate listed
// first, as a stable sort of all of them would. Checked against comparing every candidate on
// 2,448 shop cells and all 6,586 icons, with none different (2026-11-11): a real row about 4.4
// times quicker, a cell moved off its spot about 2.4 times.
function closest(slot: Planes, candidates: Candidate[], mask: Mask) {
  const pixels = mask.pixels.length;
  const slotCoarse = sumsOver(COARSE, slot.brightness);
  const slotFine = sumsOver(FINE, slot.brightness);
  const bounds = new Float64Array(candidates.length);
  candidates.forEach((candidate, index) => {
    let low = Infinity;
    for (const p of candidate.placements) {
      low = Math.min(low, lowest(slotCoarse, p.coarse, mask.coarse, pixels, low));
    }
    bounds[index] = low;
  });
  const order = Array.from(candidates.keys()).sort((a, b) => bounds[a] - bounds[b]);

  const shortlist: Ranked[] = []; // by difference, then index
  const before = (a: Ranked, b: Ranked) =>
    a.difference < b.difference || (a.difference === b.difference && a.index < b.index);
  for (const index of order) {
    const line = shortlist.length < SHORTLIST ? Infinity : shortlist[SHORTLIST - 1].difference;
    if (bounds[index] - BOUND_SLACK > line) break;
    const candidate = candidates[index];
    // Its best placement, the first of equals.
    let difference = Infinity;
    let placement = candidate.placements[0];
    for (const option of candidate.placements) {
      const limit = Math.min(difference, line) + BOUND_SLACK;
      if (lowest(slotCoarse, option.coarse, mask.coarse, pixels, limit) === Infinity) continue;
      if (lowest(slotFine, option.fine, mask.fine, pixels, limit) === Infinity) continue;
      // Past the line it can't get in; the slack keeps a tie with the line from rounding away.
      const next = brightnessDifference(
        slot.brightness,
        option.brightness,
        mask,
        Math.min(difference, line + BOUND_SLACK),
      );
      if (next < difference) {
        difference = next;
        placement = option;
      }
    }
    if (difference === Infinity) continue; // every placement past the line
    const entry = { index, candidate, placement, difference };
    if (shortlist.length === SHORTLIST && !before(entry, shortlist[SHORTLIST - 1])) continue;
    let at = shortlist.length;
    while (at > 0 && before(entry, shortlist[at - 1])) at--;
    shortlist.splice(at, 0, entry);
    if (shortlist.length > SHORTLIST) shortlist.pop();
  }

  // The shortlist by score, closest first.
  return shortlist
    .map(({ candidate, placement, difference }) => {
      const drawn = draw(candidate.image, placement.left, placement.top);
      return { candidate, score: difference + colourDifference(slot, drawn, mask) };
    })
    .sort((a, b) => a.score - b.score);
}

// What's in the slot whose top-left inside corner is at (slotX, slotY). A slot that doesn't
// fit gets a second look without its top left corner, in case a mark covers it. Only as a
// second look: leaving the corner out raises every score, and the cut-off relies on the gap.
//
// `closeCall`: icons scoring within this many times the best one count as the answer too, so
// it can come back shared with them. 1, the default, is the best icon alone. More is for a
// caller with other evidence to pick with, as a shop row has its name: recolours (Emerald and
// Sapphire Staff) have the same shape, and the stream shifts colour enough to swap them.
export function matchSlot(
  frame: RgbaImage,
  slotX: number,
  slotY: number,
  candidates: Candidate[],
  closeCall = 1,
): SlotMatch {
  const slot = readSlot(frame, slotX, slotY);
  if (isEmpty(slot)) return { kind: 'empty' };

  for (const mask of [WHOLE, WITHOUT_CORNER]) {
    const [best, ...rest] = closest(slot, candidates, mask);
    if (!best || best.score > CUT_OFF) continue;
    const limit = Math.min(CUT_OFF, best.score * closeCall);
    const close = rest.filter(({ score }) => score <= limit);
    const items = [best, ...close].flatMap(({ candidate }) => candidate.items);
    const names = new Set(items.map((item) => item.name));
    return names.size > 1
      ? { kind: 'shared', items, score: best.score }
      : { kind: 'item', item: items[0], score: best.score };
  }
  return { kind: 'unknown' };
}
