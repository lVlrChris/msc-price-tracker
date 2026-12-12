import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Point, RgbaImage } from '../../shared/types.js';
import { readNumber, SLOT_NUMBER, STORAGE_NUMBER } from './digits.js';
import { SLOT } from './icon-matching.js';

// Real stream frames, with the numbers checked by eye.
const INVENTORY = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'inventory');
const SHOPS = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'shops');

type ExpectedSlot = { row: number; col: number; quantity: number | null };
type ExpectedGrid = { side?: string; x: number; y: number; slots: ExpectedSlot[] };
type Expected = { fixtures: Record<string, { grids: ExpectedGrid[] }> };

const expected: Expected = JSON.parse(
  fs.readFileSync(path.join(INVENTORY, 'expected.json'), 'utf8'),
);
const shops: { origin: Point; shops: Record<string, { origin?: Point }> } = JSON.parse(
  fs.readFileSync(path.join(SHOPS, 'expected.json'), 'utf8'),
);

function loadImage(file: string): RgbaImage {
  const { width, height, data } = PNG.sync.read(fs.readFileSync(file));
  return { width, height, data };
}

// Where a shop row's stock starts, from the shop's origin: the same digit reader reads it.
const STOCK = { x: -135, y: 120, pitch: 40 };

function readStock(fixture: string): (number | null)[] {
  const frame = loadImage(path.join(SHOPS, `${fixture}.png`));
  const origin = shops.shops[fixture].origin ?? shops.origin;
  return [0, 1, 2, 3, 4, 5].map((slot) =>
    readNumber(frame, origin.x + STOCK.x, origin.y + STOCK.y + slot * STOCK.pitch),
  );
}

const useFixture = () => loadImage(path.join(INVENTORY, 'inventory-use.png'));
// The 1000 in the Use tab's second slot.
const THOUSAND = { x: 7 + SLOT.pitchX + SLOT_NUMBER.x, y: 50 + SLOT_NUMBER.y };

describe('readNumber on inventory and storage slots', () => {
  const grids = Object.entries(expected.fixtures).flatMap(([fixture, { grids }]) =>
    grids.map((grid) => ({ label: `${fixture} ${grid.side ?? ''}`.trim(), fixture, grid })),
  );

  it.each(grids)('reads every number in $label', ({ fixture, grid }) => {
    const frame = loadImage(path.join(INVENTORY, `${fixture}.png`));
    const start = grid.side === 'left' ? STORAGE_NUMBER : SLOT_NUMBER;
    const read = grid.slots.map(({ row, col }) =>
      readNumber(frame, grid.x + col * SLOT.pitchX + start.x, grid.y + row * SLOT.pitchY + start.y),
    );
    expect(read).toEqual(grid.slots.map((slot) => slot.quantity));
  });

  it('has every digit among the fixtures', () => {
    const numbers = Object.values(expected.fixtures)
      .flatMap(({ grids }) => grids)
      .flatMap((grid) => grid.slots.map((slot) => slot.quantity));
    expect([...new Set(numbers.join(''))].sort().join('')).toContain('0123456789');
  });
});

describe('readNumber on shop rows', () => {
  it('reads stock of 1 to 3 digits', () => {
    expect(readStock('seller-youknow69').slice(0, 5)).toEqual([1, 1, 100, 23, 98]);
  });

  it('reads the same on every row of a shop of single items', () => {
    expect(readStock('clean-jjjj')).toEqual([1, 1, 1, 1, 1, 1]);
  });
});

describe('readNumber', () => {
  it('reads B, G, R pixels like R, G, B ones', () => {
    const frame = useFixture();
    const swapped = Uint8Array.from(frame.data);
    for (let i = 0; i < swapped.length; i += 4) {
      swapped[i] = frame.data[i + 2];
      swapped[i + 2] = frame.data[i];
    }
    const image = { ...frame, data: swapped };
    expect(readNumber(image, THOUSAND.x, THOUSAND.y)).toBe(1000);
  });

  it('finds no number in an empty slot', () => {
    const frame = loadImage(path.join(INVENTORY, 'inventory-setup.png'));
    const empty = { x: 7 + 4 * SLOT.pitchX + SLOT_NUMBER.x, y: 50 + SLOT_NUMBER.y };
    expect(readNumber(frame, empty.x, empty.y)).toBeNull();
  });

  it('gives up on a digit with a little of it covered, instead of a shorter number', () => {
    const frame = useFixture();
    const covered = { ...frame, data: Uint8Array.from(frame.data) };
    // The last 2 columns of the last 0, painted white like the cursor's glove.
    const lastZero = THOUSAND.x + 5 + 8 + 8;
    for (let y = THOUSAND.y; y < THOUSAND.y + 11; y++) {
      for (let x = lastZero + 6; x < lastZero + 8; x++) {
        covered.data.fill(255, (y * frame.width + x) * 4, (y * frame.width + x) * 4 + 3);
      }
    }
    expect(readNumber(covered, THOUSAND.x, THOUSAND.y)).toBeNull();
  });

  it('stays inside the image', () => {
    const frame = useFixture();
    expect(readNumber(frame, frame.width - 2, frame.height - 2)).toBeNull();
    expect(readNumber(frame, -5, -5)).toBeNull();
  });
});
