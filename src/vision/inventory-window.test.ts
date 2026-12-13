import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { gridsToRead, openTab, slotsToRead, type Tab, type WindowKind } from './inventory-window';

// Crops that start at the window's top-left corner, from real stream frames.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'inventory');
const load = (name: string): PNG =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));

const ORIGIN = { x: 0, y: 0 };

// Each crop's window and open tab (test/fixtures/inventory/expected.json). Storage's old look
// has other tabs: those crops are only good for their slots.
const { windows }: { windows: Record<string, { kind: WindowKind; tab: Tab; oldLook?: true }> } =
  JSON.parse(fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'));
const current = Object.entries(windows).filter(([, { oldLook }]) => !oldLook);

describe('openTab', () => {
  it.each(current)('reads the open tab of %s', (name, { kind, tab }) => {
    expect(openTab(load(name), kind, ORIGIN)).toBe(tab);
  });

  // A crop starting at storage's corner. The inventory's own corner is 295 px right, 81 px down.
  it('reads the inventory when it lies on top of storage', () => {
    expect(openTab(load('overlap-inventory-over-storage'), 'inventory', { x: 295, y: 81 })).toBe(
      'Etc',
    );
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

describe('slotsToRead', () => {
  const storage = { at: ORIGIN, tab: 'Etc' as const };
  const [own, yours] = gridsToRead({ inventory: null, storage });

  it("leaves out your slots that storage tints pink: items you can't store", () => {
    const frame = load('storage-etc-cant-store');
    expect(slotsToRead(frame, yours)).toEqual(yours.slots.slice(7));
  });

  it("reads every slot of storage's own grid, and of yours when none is tinted", () => {
    expect(slotsToRead(load('storage-etc-cant-store'), own)).toEqual(own.slots);
    expect(slotsToRead(load('storage-etc-scroll-1'), yours)).toEqual(yours.slots);
  });
});
