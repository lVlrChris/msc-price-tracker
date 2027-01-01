import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { findCursor, loadCursors } from './game-cursor';
import { slotsAt } from './slot-tooltip';

// Images are decoded with a canvas in the app; here from the PNG itself. A bundled image's import
// is its path from the project folder in a test.
vi.mock('./image', async (original) => ({
  ...(await original<typeof import('./image')>()),
  loadImageData: async (url: string) =>
    PNG.sync.read(fs.readFileSync(path.join(import.meta.dirname, '..', '..', url))),
}));
beforeAll(loadCursors);

const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'inventory');
const load = (name: string): PNG =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));

const INVENTORY = { x: 0, y: 45, width: 207, height: 212 };
const STORAGE = { x: 0, y: 120, width: 415, height: 212 };
const INVENTORY_GRID = { x: 7, y: 50 };
const STORAGE_LEFT = { x: 6, y: 126 };
const STORAGE_RIGHT = { x: 214, y: 125 };

describe('findCursor', () => {
  // The hovered slots, read by eye.
  it.each([
    ['inventory-use-tooltip', INVENTORY, INVENTORY_GRID, 3, 1],
    ['inventory-use-tooltip-bronze-arrows', INVENTORY, INVENTORY_GRID, 1, 1],
    ['inventory-equip-tooltip', INVENTORY, INVENTORY_GRID, 1, 3],
    ['inventory-etc-tooltip-pushed', INVENTORY, INVENTORY_GRID, 3, 4],
    ['inventory-use-tooltip-sky', INVENTORY, INVENTORY_GRID, 3, 4],
    ['storage-tooltip-over-game', STORAGE, STORAGE_RIGHT, 3, 4],
    ['storage-tooltip-cake', STORAGE, STORAGE_RIGHT, 3, 3],
    ['storage-tooltip-cape-scroll', STORAGE, STORAGE_LEFT, 0, 3],
    ['storage-tooltip-earring-scroll', STORAGE, STORAGE_LEFT, 0, 2],
    ['storage-tooltip-two-handed-scroll', STORAGE, STORAGE_LEFT, 0, 4],
  ])('points at the hovered slot in %s', (name, area, grid, row, col) => {
    const cursor = findCursor(load(name), area);
    expect(cursor).not.toBeNull();
    expect(slotsAt(cursor!, grid)).toContainEqual({ row, col });
  });

  // The middle of the glove is pure white in some frames, pale blue in others.
  it('finds a hand that is pure white in the middle', () => {
    const frame = load('inventory-use-tooltip');
    for (let i = 0; i < frame.data.length; i += 4) {
      if (Math.min(frame.data[i], frame.data[i + 1], frame.data[i + 2]) >= 220) {
        frame.data.fill(255, i, i + 3);
      }
    }
    const cursor = findCursor(frame, INVENTORY);
    expect(cursor).not.toBeNull();
    expect(slotsAt(cursor!, INVENTORY_GRID)).toContainEqual({ row: 3, col: 1 });
  });

  // White items too: potions, gloves, a white gem. Two frames do have the hand, on the scrollbar.
  it('finds the hand in the frames that show it, and takes no item for one', () => {
    const names = fs
      .readdirSync(FIXTURES)
      .filter((file) => /^(inventory|storage)-.*\.png$/.test(file) && !file.includes('tooltip'))
      .map((file) => file.slice(0, -4));
    const found = names.filter((name) =>
      findCursor(load(name), name.startsWith('storage') ? STORAGE : INVENTORY),
    );
    expect(found).toEqual(['inventory-etc', 'inventory-setup']);
  });
});

describe('slotsAt', () => {
  it('gives the slot the point is in', () => {
    expect(slotsAt({ x: 7 + 36 * 2 + 15, y: 50 + 34 * 5 + 15 }, INVENTORY_GRID)).toEqual([
      { row: 5, col: 2 },
    ]);
  });

  it('gives both slots on the line between them', () => {
    expect(slotsAt({ x: 7 + 34, y: 60 }, INVENTORY_GRID)).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: 1 },
    ]);
  });

  it('gives none outside the grid', () => {
    expect(slotsAt({ x: 300, y: 60 }, INVENTORY_GRID)).toEqual([]);
  });
});
