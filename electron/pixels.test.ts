import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Point } from '../shared/types.js';
import { isSoldOut, rowIsCovered, type Bitmap } from './pixels.js';
import { ROWS } from './shop-layout.js';

// Shop crops from real game frames, with the readings checked by eye when they were made.
const FIXTURES = path.join(import.meta.dirname, '..', 'test', 'fixtures', 'shops');

type Expected = {
  origin: Point;
  shops: Record<string, { coveredSlots: number[]; rows: { slot: number; soldOut: boolean }[] }>;
};
const expected: Expected = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'));
const { origin } = expected;

// PNG files decode to R, G, B, A; the app's frames are B, G, R, A (Windows' order).
function loadFixture(name: string): Bitmap {
  const png = PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));
  const data = Buffer.from(png.data);
  for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
  return { width: png.width, height: png.height, data };
}

function coveredSlots(bitmap: Bitmap): number[] {
  return Array.from({ length: ROWS.count }, (_, slot) => slot).filter((slot) =>
    rowIsCovered(bitmap, origin, slot),
  );
}

describe('rowIsCovered', () => {
  // it.each runs the same test once per fixture; $0 puts the name in the test title.
  it.each(Object.entries(expected.shops))('finds the covered rows in %s', (name, shop) => {
    expect(coveredSlots(loadFixture(name))).toEqual(shop.coveredSlots);
  });

  it('does not treat a clicked (orange) row as covered', () => {
    expect(rowIsCovered(loadFixture('selected-row-4'), origin, 3)).toBe(false);
  });
});

describe('isSoldOut', () => {
  it.each(Object.entries(expected.shops))('marks the greyed-out rows in %s', (name, shop) => {
    const bitmap = loadFixture(name);
    for (const row of shop.rows) {
      expect(isSoldOut(bitmap, origin, row.slot), `slot ${row.slot}`).toBe(row.soldOut);
    }
  });
});
