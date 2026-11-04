import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { openTab, type Tab, type WindowKind } from './inventory-window';

// Crops that start at the window's top-left corner, from real stream frames.
const FIXTURES = path.join(import.meta.dirname, '..', 'test', 'fixtures', 'inventory');
const load = (name: string): PNG =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));

const ORIGIN = { x: 0, y: 0 };

describe('openTab', () => {
  it.each<[string, WindowKind, Tab]>([
    ['inventory-equip', 'inventory', 'Equip'],
    ['inventory-use', 'inventory', 'Use'],
    ['inventory-setup', 'inventory', 'Set Up'],
    ['inventory-etc', 'inventory', 'Etc'],
    ['inventory-etc-sorted', 'inventory', 'Etc'],
    ['inventory-equip-tooltip', 'inventory', 'Equip'],
    ['inventory-use-pale-tab', 'inventory', 'Use'],
    ['storage-equip', 'storage', 'Equip'],
    ['storage-use-selected', 'storage', 'Use'],
    ['storage-etc', 'storage', 'Etc'],
    ['storage-etc-2', 'storage', 'Etc'],
  ])('reads the open tab of %s', (name, kind, tab) => {
    expect(openTab(load(name), kind, ORIGIN)).toBe(tab);
  });

  // Crops starting at storage's corner. The inventory's own corner is 295 px right, 81 px down.
  it('reads both windows when the inventory lies on top of storage', () => {
    const frame = load('overlap-inventory-over-storage');
    expect(openTab(frame, 'storage', ORIGIN)).toBe('Equip');
    expect(openTab(frame, 'inventory', { x: 295, y: 81 })).toBe('Etc');
  });

  it('reads storage when it lies on top of the inventory', () => {
    expect(openTab(load('overlap-storage-over-inventory'), 'storage', ORIGIN)).toBe('Equip');
  });

  it('finds the tab at any position in a frame', () => {
    const crop = load('inventory-etc');
    const frame = new PNG({ width: crop.width + 100, height: crop.height + 60 });
    PNG.bitblt(crop, frame, 0, 0, crop.width, crop.height, 100, 60);
    expect(openTab(frame, 'inventory', { x: 100, y: 60 })).toBe('Etc');
  });

  it('reports no tab when none is pink', () => {
    const grey = new PNG({ width: 300, height: 300 });
    grey.data.fill(200);
    expect(openTab(grey, 'inventory', ORIGIN)).toBeNull();
  });

  it('stays inside the frame', () => {
    expect(openTab(load('inventory-use'), 'inventory', { x: -500, y: 900 })).toBeNull();
  });
});
