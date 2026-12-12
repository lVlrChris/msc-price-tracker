import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Point } from '../../shared/types.js';
import { findTooltip, isSoldOut, rowIsCovered, type Bitmap } from './pixels.js';
import { ROWS, tooltipSlots } from './shop-layout.js';

// Shop crops from real game frames, with the readings checked by eye when they were made.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'shops');

type Expected = {
  origin: Point;
  shops: Record<
    string,
    {
      origin?: Point; // fixtures cut from a different calibration carry their own
      // Left out by fixtures that are only there for their seller name: not checked then.
      coveredSlots?: number[];
      tooltip?: { title: string; slots: number[] } | null;
      rows?: { slot: number; soldOut: boolean }[];
    }
  >;
};
const expected: Expected = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);
const { origin } = expected;
const originOf = (name: string): Point => expected.shops[name].origin ?? origin;

// The fixtures that set this field, as [name, value] pairs for it.each.
function fixturesWith<K extends 'coveredSlots' | 'tooltip' | 'rows'>(field: K) {
  return Object.entries(expected.shops)
    .filter(([, shop]) => field in shop)
    .map(([name, shop]) => [name, shop[field]!] as const);
}

// PNG files decode to R, G, B, A; the app's frames are B, G, R, A (Windows' order).
function loadFixture(name: string): Bitmap {
  const png = PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));
  const data = Buffer.from(png.data);
  for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
  return { width: png.width, height: png.height, data };
}

function coveredSlots(bitmap: Bitmap, at: Point): number[] {
  return Array.from({ length: ROWS.count }, (_, slot) => slot).filter((slot) =>
    rowIsCovered(bitmap, at, slot),
  );
}

describe('rowIsCovered', () => {
  // it.each runs the same test once per fixture; $0 puts the name in the test title.
  it.each(fixturesWith('coveredSlots'))('finds the covered rows in %s', (name, slots) => {
    expect(coveredSlots(loadFixture(name), originOf(name))).toEqual(slots);
  });

  it('does not treat a clicked (orange) row as covered', () => {
    expect(rowIsCovered(loadFixture('selected-row-4'), origin, 3)).toBe(false);
  });
});

describe('isSoldOut', () => {
  it.each(fixturesWith('rows'))('marks the greyed-out rows in %s', (name, rows) => {
    const bitmap = loadFixture(name);
    for (const row of rows) {
      expect(isSoldOut(bitmap, originOf(name), row.slot), `slot ${row.slot}`).toBe(row.soldOut);
    }
  });
});

describe('findTooltip', () => {
  it.each(fixturesWith('tooltip'))('finds the tooltip in %s, if any', (name, tooltip) => {
    const box = findTooltip(loadFixture(name), originOf(name));
    expect(box && tooltipSlots(box)).toEqual(tooltip?.slots ?? null);
  });

  it('finds the whole box, also where the cursor covers its corner', () => {
    // In the screenshot the box runs from x 108 to 395.
    expect(findTooltip(loadFixture('tooltip-rows-2-5'), origin)).toEqual({
      x: 108 - origin.x,
      y: 232 - origin.y,
      width: 288,
    });
  });

  it('finds the left edge over an orange (selected) row', () => {
    expect(findTooltip(loadFixture('selected-row-with-tooltip'), origin)?.x).toBe(179 - origin.x);
  });
});
