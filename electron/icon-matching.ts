import { createHash } from 'node:crypto';
import type { RgbaImage } from '../shared/types.js';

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
type Placement = { left: number; top: number; brightness: Float32Array };

// One distinct icon, and every item that has it.
export type Candidate = { items: IconItem[]; image: RgbaImage; placements: Placement[] };

// Which pixels count: a list of pixel indexes, and of colour blocks.
type Mask = { pixels: number[]; blocks: number[][] };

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
  return { pixels, blocks };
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
        return { left, top, brightness: draw(image, left, top).brightness };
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

function closest(slot: Planes, candidates: Candidate[], mask: Mask) {
  const ranked = candidates.map((candidate) => {
    let difference = Infinity;
    let placement = candidate.placements[0];
    for (const option of candidate.placements) {
      const next = brightnessDifference(slot.brightness, option.brightness, mask, difference);
      if (next < difference) {
        difference = next;
        placement = option;
      }
    }
    return { candidate, placement, difference };
  });
  ranked.sort((a, b) => a.difference - b.difference);

  // The shortlist by score, closest first.
  return ranked
    .slice(0, SHORTLIST)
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
