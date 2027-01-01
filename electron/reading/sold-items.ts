import type { Point, Region } from '../../shared/types.js';
import type { SoldEntry, SoldItems } from '../../shared/own-shop.js';
import type { Bitmap } from './pixels.js';

// The Sold Items window, which opens beside your own shop (docs/own-shop-plan.md): an item, its
// buyer and how many on three lines per sale, then the totals in the row after the last one. No
// Electron imports, so tests can load it.

// Relative to the button image, like shop-layout.ts. Measured on one screenshot, 2027-01-01.
const ROWS = { count: 4, pitch: 58, lineTops: [-27, -9, 8] };
const TEXT = { x: 431, width: 159, height: 16 };
const RIGHT = 618; // the window's outer edge
const LINE_X = { from: 432, to: 588 };
// Lines that are one colour from side to side: the list's top and bottom, and between the rows.
const BORDER = [91, 123, 158];
const SEPARATOR = [147, 167, 189];
const LINES = [
  { y: -37, color: BORDER },
  ...[27, 85, 143].map((y) => ({ y, color: SEPARATOR })),
  { y: 207, color: BORDER },
];
const TOLERANCE = 10;
const TEXT_MAX = 100; // its letters are black; an empty line's darkest is its background, 205

export const SOLD_ITEMS_RIGHT = RIGHT;

// Whether it's open, in the place the game opens it, with nothing over it.
export function soldItemsOpen({ width, height, data }: Bitmap, origin: Point): boolean {
  const last = LINES[LINES.length - 1].y;
  if (origin.y + LINES[0].y < 0 || origin.y + last >= height || origin.x + LINE_X.to >= width) {
    return false;
  }
  return LINES.every(({ y, color: [r, g, b] }) => {
    for (let x = LINE_X.from; x <= LINE_X.to; x++) {
      const i = ((origin.y + y) * width + origin.x + x) * 4;
      if (
        Math.abs(data[i + 2] - r) > TOLERANCE ||
        Math.abs(data[i + 1] - g) > TOLERANCE ||
        Math.abs(data[i] - b) > TOLERANCE
      ) {
        return false;
      }
    }
    return true;
  });
}

// The lines with something written on them, per row; an empty row has none.
export function soldItemsLines(bitmap: Bitmap, origin: Point): Region[][] {
  const rows: Region[][] = [];
  for (let row = 0; row < ROWS.count; row++) {
    const lines = ROWS.lineTops.map((top) => ({
      x: TEXT.x,
      y: top + row * ROWS.pitch,
      width: TEXT.width,
      height: TEXT.height,
    }));
    if (lines.every((line) => hasText(bitmap, origin, line))) rows.push(lines);
  }
  return rows;
}

function hasText({ width, data }: Bitmap, origin: Point, line: Region): boolean {
  for (let y = origin.y + line.y; y < origin.y + line.y + line.height; y++) {
    for (let x = origin.x + line.x; x < origin.x + line.x + line.width; x++) {
      const i = (y * width + x) * 4;
      if (Math.max(data[i], data[i + 1], data[i + 2]) < TEXT_MAX) return true;
    }
  }
  return false;
}

const mesos = (text: string): number | null => {
  const match = /^([\d,.\s]+)\s*mesos/i.exec(text);
  const digits = match?.[1].replace(/\D/g, '');
  return digits ? Number(digits) : null;
};

// The game keeps 3%. Totals that don't fit that were misread; a few mesos go to rounding each sale.
const feeFits = (sales: number, received: number) =>
  received <= sales && Math.abs(sales * 0.97 - received) <= Math.max(20, sales * 0.001);

// What its rows say. A row that reads as neither a sale nor the totals is left out: the next look
// with other pixels may do better.
export function parseSoldItems(rows: string[][]): SoldItems {
  const entries: SoldEntry[] = [];
  let totals: SoldItems['totals'] = null;
  for (const [first, second, third] of rows) {
    const buyer = /^Buyer\W*(\w+)/i.exec(second);
    const count = /purchased\W*(\d[\d,]*)/i.exec(third);
    if (buyer && count) {
      entries.push({ name: first, buyer: buyer[1], count: Number(count[1].replace(/,/g, '')) });
    } else if (/^Total\s*Sales/i.test(first)) {
      const sales = mesos(second);
      const received = mesos(third);
      if (sales !== null && received !== null && feeFits(sales, received)) {
        totals = { sales, received };
      }
    }
  }
  return { entries, totals };
}
