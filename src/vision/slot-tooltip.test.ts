import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Region } from '../../shared/types';
import { findSlotTooltip, hoveredSlots } from './slot-tooltip';

// Crops that start at the window's corner, from real stream frames.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'inventory');
const load = (name: string): PNG =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));

// The grid area, where a tooltip can start.
const INVENTORY: Region = { x: 0, y: 45, width: 207, height: 212 };
const STORAGE: Region = { x: 0, y: 120, width: 415, height: 212 };
const STORAGE_LEFT = { x: 6, y: 126 };
const STORAGE_RIGHT = { x: 214, y: 125 };
const INVENTORY_GRID = { x: 7, y: 50 };

// Each crop's window, and the item its tooltip names (test/fixtures/inventory/expected.json).
const { windows }: { windows: Record<string, { kind: string; tooltip?: string }> } = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);

describe('findSlotTooltip', () => {
  it('finds the tooltip in each fixture that shows one', () => {
    for (const [name, { kind, tooltip }] of Object.entries(windows)) {
      if (!tooltip) continue;
      const found = findSlotTooltip(load(name), kind === 'storage' ? STORAGE : INVENTORY);
      expect(found, name).not.toBeNull();
    }
  });

  it.each(['inventory-use', 'inventory-etc', 'inventory-setup'])('finds none in %s', (name) => {
    expect(findSlotTooltip(load(name), INVENTORY)).toBeNull();
  });

  it.each(['storage-equip', 'storage-etc-2'])('finds none in %s', (name) => {
    expect(findSlotTooltip(load(name), STORAGE)).toBeNull();
  });

  it('finds the box across the bright strip between the storage grids', () => {
    const tooltip = findSlotTooltip(load('storage-tooltip-cape-scroll'), STORAGE);
    expect(tooltip).toMatchObject({ x: 125, y: 146 });
  });

  it('ends the title region at the end of the letters, not at the crop', () => {
    const frame = load('storage-tooltip-cape-scroll');
    const { title } = findSlotTooltip(frame, STORAGE)!;
    expect(title.width).toBeGreaterThan(180);
    expect(title.x + title.width).toBeLessThan(frame.width);
  });

  // A blue sky at the window's right edge used to pass for the box, from its first blue line down.
  it('finds the box over the game, not the sky above it', () => {
    const tooltip = findSlotTooltip(load('inventory-use-tooltip-sky'), INVENTORY);
    expect(tooltip).toMatchObject({ x: 169, y: 190, title: { x: 184, y: 197 } });
  });

  it('takes no sky for a tooltip', () => {
    const above = { ...INVENTORY, height: 80 }; // the tooltip is out of reach below
    expect(findSlotTooltip(load('inventory-use-tooltip-sky'), above)).toBeNull();
  });

  it('finds a box that is nearly all outside the window', () => {
    const tooltip = findSlotTooltip(load('storage-tooltip-over-game'), STORAGE);
    expect(tooltip).toMatchObject({ x: 370, y: 245 });
  });

  // Some items have a line under their title, such as "Account-bound". Made from a real tooltip by
  // moving its title up a line: the one frame with it shows another player's name.
  it.each([
    ['its dot', false],
    ['the orange line, with the dot under the cursor', true],
  ])('finds a title a line higher by %s', (_name, orange) => {
    const frame = load('inventory-use-tooltip-bronze-arrows');
    const at = (x: number, y: number) => (y * frame.width + x) * 4;
    const [left, top, line] = [62, 118, 19];
    for (let y = top; y < top + 28; y++) {
      frame.data.copy(frame.data, at(left, y - line), at(left, y), at(frame.width, y));
    }
    for (let y = top + 28 - line; y < top + 28; y++) {
      for (let x = left; x < frame.width; x++) frame.data.set([74, 76, 120], at(x, y));
    }
    if (orange) {
      for (let y = top - line; y < top; y++) {
        for (let x = 66; x < 76; x++) frame.data.set([74, 76, 120], at(x, y));
      }
      for (let y = 128; y < 137; y++) {
        for (let x = 80; x < 180; x += 3) frame.data.set([255, 153, 34], at(x, y));
      }
    }
    const tooltip = findSlotTooltip(frame, INVENTORY)!;
    expect(Math.abs(tooltip.title.y - 106)).toBeLessThanOrEqual(1);
    expect(tooltip.x).toBe(60);
  });

  it('finds a tooltip in the inventory', () => {
    const tooltip = findSlotTooltip(load('inventory-use-tooltip-bronze-arrows'), INVENTORY);
    expect(tooltip).toMatchObject({ x: 60, y: 118 });
  });
});

describe('hoveredSlots', () => {
  const box = (x: number, y: number) => ({ x, y, title: { x, y, width: 1, height: 1 } });

  // Slots read by eye from the same frames, and the box each tooltip really had.
  it.each([
    ['Cape Weapon Def. Scroll', box(125, 146), 0, 3],
    ['Blue Mushroom Cap', box(154, 181), 1, 4],
  ])('includes the slot under %s in storage', (_name, tooltip, row, col) => {
    expect(hoveredSlots(tooltip, 'storage', STORAGE_LEFT)).toContainEqual({ row, col });
  });

  it.each([
    ['White Potion', box(307, 209), 2, 2],
    ['Cake', box(323, 247), 3, 3],
  ])('includes the slot under %s in the right grid', (_name, tooltip, row, col) => {
    expect(hoveredSlots(tooltip, 'storage', STORAGE_RIGHT)).toContainEqual({ row, col });
  });

  it.each([
    ['Fried Chicken', box(122, 210), 4, 3],
    ['Spool of Thread', box(101, 246), 5, 2],
    ['Bronze Arrows', box(58, 118), 1, 1],
    ['Horny Mushroom Cap', box(14, 230), 4, 0],
  ])('includes the slot under %s in the inventory', (_name, tooltip, row, col) => {
    expect(hoveredSlots(tooltip, 'inventory', INVENTORY_GRID)).toContainEqual({ row, col });
  });

  it('narrows it down to a few slots', () => {
    expect(hoveredSlots(box(58, 118), 'inventory', INVENTORY_GRID).length).toBeLessThanOrEqual(4);
  });

  it('gives no slots for a box outside the grid', () => {
    expect(hoveredSlots(box(900, 900), 'inventory', INVENTORY_GRID)).toEqual([]);
  });
});
