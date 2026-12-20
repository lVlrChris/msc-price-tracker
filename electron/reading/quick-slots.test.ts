import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { RgbaImage } from '../../shared/types.js';
import { buildCandidates, type IconItem } from './icon-matching.js';
import { isQuickSlotPictures, QUICK_SLOT, readQuickSlot } from './quick-slots.js';

// The quick slots' part of real frames, checked by eye. The icons are the items in them plus a few
// look-alikes; every Use item's icon was tried on 95 kept frames.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'quick-slots');
const ROWS = 4; // in a fixture, the top one or two being scenery

function loadImage(file: string): RgbaImage {
  const { width, height, data } = PNG.sync.read(fs.readFileSync(path.join(FIXTURES, file)));
  return { width, height, data: new Uint8Array(data) };
}

const catalog: IconItem[] = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'icons', 'catalog.json'), 'utf8'),
);
const candidates = buildCandidates(
  catalog.map((item) => ({ item, image: loadImage(`icons/${item.id}.png`) })),
);

// A slot's picture; row 0 is the bottom one.
function slotOf(frame: RgbaImage, row: number, column: number): RgbaImage {
  const { width, height } = QUICK_SLOT;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const start = (((ROWS - 1 - row) * height + y) * frame.width + column * width) * 4;
    data.set(frame.data.subarray(start, start + width * 4), y * width * 4);
  }
  return { width, height, data };
}

// What each slot shows, the top row first: "name count", or - without a number.
function shown(file: string, rows: number): string[][] {
  const frame = loadImage(file);
  return Array.from({ length: rows }, (_, i) =>
    [0, 1, 2, 3].map((column) => {
      const { count, items } = readQuickSlot(slotOf(frame, rows - 1 - i, column), candidates);
      return count === null ? '-' : `${items[0]?.name ?? '?'} ${count}`;
    }),
  );
}

describe('readQuickSlot', () => {
  it('reads the item and the number in each slot, under the key and all', () => {
    expect(shown('three-rows.png', 3)).toEqual([
      ['-', '? 20', '-', '-'], // a festive roast, not on the item list
      ['-', 'Pet Food 39', 'Orange Potion 202', '-'],
      ['-', '-', 'Meat 148', 'Lemon 303'], // the second is a chair: no number
    ]);
    expect(shown('hot-dogs-155.png', 2)).toEqual([
      ['-', 'Pet Food 93', 'Hot Dog 155', 'Lemon 65'],
      ['-', '-', 'Unagi 20', 'Blue Potion 55'],
    ]);
  });

  it('still knows an item that ran out', () => {
    expect(shown('hot-dogs-gone.png', 2)[0][2]).toBe('Hot Dog 0');
    expect(shown('lemons-gone.png', 2)).toEqual([
      ['-', '-', 'Red Potion 0', 'Blue Potion 22'],
      ['-', '-', 'Fried Chicken 25', 'Lemon 0'],
    ]);
  });

  it("gives no item for one that isn't on the list, however close another comes", () => {
    expect(shown('not-on-the-list.png', 2)[0]).toEqual([
      'Red Potion 11',
      'Pet Food 2',
      'Orange Potion 20',
      '? 16', // a slice of cake, closest to an Orange
    ]);
  });

  it('gives every item with the same icon', () => {
    const { items } = readQuickSlot(slotOf(loadImage('three-rows.png'), 0, 3), candidates);
    expect(items.map(({ id }) => id).sort()).toEqual([2010005, 2010008]);
  });

  it("doesn't take an item half covered for another", () => {
    const slot = slotOf(loadImage('three-rows.png'), 0, 2);
    for (let y = 8; y < 20; y++) {
      for (let x = 8; x < 35; x++) slot.data.set([240, 240, 240, 255], (y * slot.width + x) * 4);
    }
    expect(readQuickSlot(slot, candidates)).toEqual({ count: 148, items: [] });
  });
});

describe('isQuickSlotPictures', () => {
  const picture = { ...QUICK_SLOT, data: new Uint8Array(QUICK_SLOT.width * QUICK_SLOT.height * 4) };

  it('takes slot pictures only, and not too many', () => {
    expect(isQuickSlotPictures([picture])).toBe(true);
    expect(isQuickSlotPictures([{ ...picture, width: 36 }])).toBe(false);
    expect(isQuickSlotPictures([{ ...picture, data: new Uint8Array(4) }])).toBe(false);
    expect(isQuickSlotPictures([null])).toBe(false);
    expect(isQuickSlotPictures(Array(33).fill(picture))).toBe(false);
  });
});
