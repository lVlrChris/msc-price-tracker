import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { RgbaImage } from '../../shared/types.js';
import {
  COLUMNS,
  CROP_LEFT,
  readGridSlots,
  slotPicture,
  SLOTS,
  type ReadingCache,
} from './grid-reading.js';
import { buildCandidates, forCategory, SLOT, type IconItem } from './icon-matching.js';

// The same answers as the matcher's and the digit reader's own tests, through a crop of the grid
// like the scan sends.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'inventory');

type ExpectedSlot = {
  row: number;
  col: number;
  item: string | null;
  sharedIcon?: boolean;
  quantity: number | null;
};
type ExpectedGrid = { side?: string; tab: string; x: number; y: number; slots: ExpectedSlot[] };
const { fixtures }: { fixtures: Record<string, { grids: ExpectedGrid[] }> } = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);
const catalog: IconItem[] = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'icons', 'catalog.json'), 'utf8'),
);

const load = (file: string): RgbaImage => {
  const { width, height, data } = PNG.sync.read(fs.readFileSync(file));
  return { width, height, data };
};
const candidates = buildCandidates(
  catalog.map((item) => ({ item, image: load(path.join(FIXTURES, 'icons', `${item.id}.png`)) })),
);
const CATEGORIES: Record<string, string> = {
  Equip: 'Equip',
  Use: 'Use',
  'Set Up': 'Setup',
  Etc: 'Etc',
};

// The grid's area, as the scan crops it.
function cropGrid(frame: RgbaImage, grid: ExpectedGrid): RgbaImage {
  const left = grid.x - CROP_LEFT;
  const width = COLUMNS * SLOT.pitchX + CROP_LEFT;
  const height = Math.min(6 * SLOT.pitchY, frame.height - grid.y);
  const data = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const start = ((grid.y + row) * frame.width + left) * 4;
    data.set(frame.data.subarray(start, start + width * 4), row * width * 4);
  }
  return { width, height, data };
}

const ALL_SLOTS = Array.from({ length: SLOTS }, (_, slot) => slot);

function read(fixture: string, grid: ExpectedGrid, cache: ReadingCache = new Map()) {
  return readGridSlots(
    {
      image: cropGrid(load(path.join(FIXTURES, `${fixture}.png`)), grid),
      slots: ALL_SLOTS,
      storageNumbers: grid.side === 'left',
      candidates: grid.tab === 'All' ? candidates : forCategory(candidates, CATEGORIES[grid.tab]),
      cacheScope: grid.tab,
    },
    cache,
  );
}

describe('readGridSlots', () => {
  const grids = Object.entries(fixtures).flatMap(([fixture, { grids }]) =>
    grids.map((grid) => ({ label: `${fixture} ${grid.side ?? ''}`.trim(), fixture, grid })),
  );

  it.each(grids)('reads items and numbers of $label', ({ fixture, grid }) => {
    const readings = read(fixture, grid);
    for (const slot of ALL_SLOTS) {
      const want = grid.slots.find((s) => s.row * COLUMNS + s.col === slot);
      const { match, quantity } = readings.get(slot)!;
      if (!want) expect(match.kind, `slot ${slot}`).toBe('empty');
      else {
        const named = match.kind === 'item' ? match.item.name : match.kind;
        expect(named, `slot ${slot}`).toBe(want.sharedIcon ? 'shared' : (want.item ?? 'unknown'));
        expect(quantity, `slot ${slot}`).toBe(want.quantity);
      }
    }
  });

  it('reads only the slots asked for', () => {
    const { fixture, grid } = grids[0];
    const image = cropGrid(load(path.join(FIXTURES, `${fixture}.png`)), grid);
    const readings = readGridSlots(
      { image, slots: [2, 7], storageNumbers: false, candidates, cacheScope: 'x' },
      new Map(),
    );
    expect([...readings.keys()]).toEqual([2, 7]);
  });

  it('reads unchanged slots from the cache', () => {
    const { fixture, grid } = grids[0];
    const cache: ReadingCache = new Map();
    const first = read(fixture, grid, cache);
    const second = read(fixture, grid, cache);
    expect(second.get(0)).toBe(first.get(0));
  });

  it('gives different slots different keys, and the same pictures the same key', () => {
    const use = fixtures['inventory-use'].grids[0];
    const readings = read('inventory-use', use);
    // Slots 1 to 3 are three identical stacks of arrows; slot 4 holds another stack.
    expect(readings.get(1)!.pixelsKey).toBe(readings.get(2)!.pixelsKey);
    expect(readings.get(1)!.pixelsKey).not.toBe(readings.get(4)!.pixelsKey);
  });
});

describe('slotPicture', () => {
  it('cuts one slot out of the grid', () => {
    const use = fixtures['inventory-use'].grids[0];
    const image = cropGrid(load(path.join(FIXTURES, 'inventory-use.png')), use);
    expect(slotPicture(image, 6)).toMatchObject({ width: 33, height: 31 });
  });
});
