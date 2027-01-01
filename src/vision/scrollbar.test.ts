import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { BARS } from './inventory-window';
import { learnScrollRows, readScrollbar, rowsFrom, rowsScrolled, rowShift } from './scrollbar';

const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'inventory');
const load = (name: string): PNG =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));

const ORIGIN = { x: 0, y: 0 };

// Where each kept frame's handles are (test/fixtures/inventory/expected.json, `scroll`): its top,
// in px below its top position, or null for a grey bar. `own` is storage's own grid.
type Scroll = { inventory?: number | null; own?: number };
const { windows }: { windows: Record<string, { kind: string; scroll?: Scroll }> } = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);
const scrolled = Object.entries(windows).flatMap(([name, { kind, scroll }]) => {
  if (!scroll) return [];
  const bars: [string, keyof typeof BARS, number | null][] = [];
  if (kind === 'inventory') bars.push([name, 'inventory', scroll.inventory ?? null]);
  else {
    bars.push([name, 'storageOwn', scroll.own ?? null]);
    bars.push([name, 'storageInventory', scroll.inventory ?? null]);
  }
  return bars;
});

// A grid crop as src/vision/grid-reader.ts cuts it, from a window crop.
function gridCrop(png: PNG, at: { x: number; y: number }): PNG {
  const crop = new PNG({ width: 182, height: 204 });
  PNG.bitblt(png, crop, at.x - 2, at.y, 182, 204, 0, 0);
  return crop;
}
const GRID_AT = {
  inventory: { x: 7, y: 50 },
  storageOwn: { x: 6, y: 126 },
  storageInventory: { x: 214, y: 125 },
};

describe('readScrollbar', () => {
  it.each(scrolled)('reads the handle of %s, %s', (name, bar, position) => {
    const state = readScrollbar(load(name), ORIGIN, BARS[bar]);
    expect(state).toEqual(
      position === null ? { kind: 'fixed' } : { kind: 'at', position, travel: BARS[bar].travel },
    );
  });

  // Stream frames, from before the inventory scrolled: its bar was grey, storage's at the top.
  it.each(['inventory-use', 'inventory-etc', 'inventory-equip'])(
    'sees %s does not scroll',
    (name) => {
      expect(readScrollbar(load(name), ORIGIN, BARS.inventory)).toEqual({ kind: 'fixed' });
    },
  );

  it.each(['storage-equip', 'storage-use-2'])("sees storage's handle at the top in %s", (name) => {
    expect(readScrollbar(load(name), ORIGIN, BARS.storageOwn)).toMatchObject({ position: 0 });
  });

  it('says hidden with the handle painted over', () => {
    const covered = load('storage-etc-scroll-2');
    for (let y = 137; y < 315; y++) {
      for (let x = 188; x < 200; x++)
        covered.data.fill(220, (y * covered.width + x) * 4, (y * covered.width + x) * 4 + 3);
    }
    expect(readScrollbar(covered, ORIGIN, BARS.storageOwn)).toEqual({ kind: 'hidden' });
  });
});

describe('rowsScrolled', () => {
  const at = (position: number, travel = 152) => ({ position, travel });

  it('turns a position into rows', () => {
    expect([0, 38, 76, 114, 152].map((p) => rowsScrolled(at(p), 4))).toEqual([0, 1, 2, 3, 4]);
    expect(rowsScrolled(at(151, 151), 1)).toBe(1);
  });

  it('allows a few px either way', () => {
    expect(rowsScrolled(at(40), 4)).toBe(1);
    expect(rowsScrolled(at(36), 4)).toBe(1);
  });

  it("says null for a position between a tab's steps", () => {
    expect(rowsScrolled(at(76), 1)).toBeNull();
    expect(rowsScrolled(at(19), 4)).toBeNull();
  });
});

describe('rowShift', () => {
  const own = (n: number) => gridCrop(load(`storage-etc-scroll-${n}`), GRID_AT.storageOwn);
  const etc = (name: string) => gridCrop(load(name), GRID_AT.inventory);

  it("finds storage's grid one row further down", () => {
    expect(rowShift(own(1), own(2), true)).toBe(1);
    expect(rowShift(own(1), own(3), true)).toBe(2);
  });

  it('finds it scrolled back up', () => {
    expect(rowShift(own(3), own(1), false)).toBe(-2);
  });

  it('finds the Etc tab one row down, with the cursor on a slot', () => {
    expect(
      rowShift(etc('inventory-etc-scroll-top'), etc('inventory-etc-scroll-bottom'), true),
    ).toBe(1);
  });

  it("finds nothing when the grids don't line up", () => {
    expect(rowShift(own(1), etc('inventory-etc-scroll-top'), true)).toBeNull();
  });
});

describe('learnScrollRows', () => {
  const own = (n: number) => ({
    crop: gridCrop(load(`storage-etc-scroll-${n}`), GRID_AT.storageOwn),
    position: n * 38,
    travel: 152,
  });

  it("learns storage's 4 rows from one step, or two at once", () => {
    expect(learnScrollRows(own(1), own(2))).toBe(4);
    expect(learnScrollRows(own(1), own(3))).toBe(4);
    expect(learnScrollRows(own(4), own(2))).toBe(4);
  });

  it("learns the Etc tab's 1 row", () => {
    const crop = (name: string) => gridCrop(load(name), GRID_AT.inventory);
    const top = { crop: crop('inventory-etc-scroll-top'), position: 0, travel: 151 };
    const bottom = { crop: crop('inventory-etc-scroll-bottom'), position: 151, travel: 151 };
    expect(learnScrollRows(top, bottom)).toBe(1);
  });

  it("learns nothing when the handle didn't move", () => {
    expect(learnScrollRows(own(2), { ...own(3), position: 76 })).toBeNull();
  });
});

describe('rowsFrom', () => {
  it('gives how many rows a tab scrolls from one known row', () => {
    expect(rowsFrom({ position: 76, travel: 152 }, 2)).toBe(4);
    expect(rowsFrom({ position: 151, travel: 151 }, 2)).toBe(2); // at the bottom
  });

  it('gives null at the top, or when the handle is not on a step', () => {
    expect(rowsFrom({ position: 76, travel: 152 }, 0)).toBeNull();
    expect(rowsFrom({ position: 1, travel: 152 }, 1)).toBeNull();
    expect(rowsFrom({ position: 100, travel: 152 }, 1)).toBeNull();
  });
});
