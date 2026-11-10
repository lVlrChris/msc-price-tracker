import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { GridRead, GridResult } from '../shared/types';
import { createGridReader } from './grid-reader';
import type { OpenWindows } from './grid-watcher';
import { gridsToRead, storageAtTop } from './inventory-window';

const FIXTURES = path.join(import.meta.dirname, '..', 'test', 'fixtures', 'inventory');
const load = (name: string): PNG =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));

// The test run has no browser, so no ImageData: this has what cropPixels and samePixels use.
class FakeImageData {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}
beforeAll(() => vi.stubGlobal('ImageData', FakeImageData));

function frameOf(name: string, width = 300, height = 340) {
  const crop = load(name);
  const frame = new FakeImageData(Math.max(width, crop.width), Math.max(height, crop.height));
  for (let y = 0; y < crop.height; y++) {
    const row = crop.data.subarray(y * crop.width * 4, (y + 1) * crop.width * 4);
    frame.data.set(row, y * frame.width * 4);
  }
  return frame as unknown as ImageData;
}

const inventory = (tab: 'Use' | 'Etc' | null = 'Use'): OpenWindows => ({
  inventory: { at: { x: 0, y: 0 }, tab },
  storage: null,
});

describe('gridsToRead', () => {
  it('reads the inventory with every slot', () => {
    const [grid] = gridsToRead(load('inventory-use'), inventory());
    expect(grid).toMatchObject({ owner: 'character', tab: 'Use', at: { x: 7, y: 50 } });
    expect(grid.slots).toHaveLength(30);
  });

  it('reads nothing on a tab that is not scanned', () => {
    expect(gridsToRead(load('inventory-use'), inventory(null))).toEqual([]);
  });

  it("reads both of storage's grids, its own with its numbers 1 px higher", () => {
    const windows: OpenWindows = {
      inventory: null,
      storage: { at: { x: 0, y: 0 }, tab: 'Equip' },
    };
    const grids = gridsToRead(load('storage-equip'), windows);
    expect(grids.map(({ owner, tab, storageNumbers }) => [owner, tab, storageNumbers])).toEqual([
      ['storage', 'All', true],
      ['character', 'Equip', false],
    ]);
  });

  // The real frame: the inventory's corner lies 295 px right, 81 px down, over storage's right grid.
  it('leaves out the slots the other window lies on', () => {
    const windows: OpenWindows = {
      inventory: { at: { x: 295, y: 81 }, tab: 'Etc' },
      storage: { at: { x: 0, y: 0 }, tab: 'Equip' },
    };
    const grids = gridsToRead(load('overlap-inventory-over-storage'), windows);
    const right = grids.find((grid) => grid.id === 'storage Equip')!;
    const own = grids.find((grid) => grid.id === 'storage')!;
    // Storage's right grid starts at 214: the inventory covers its columns from 295 on.
    expect(right.slots).toEqual([0, 1, 5, 6, 10, 11, 15, 16, 20, 21, 25, 26]);
    expect(own.slots).toHaveLength(30);
  });

  it("doesn't read the inventory's slots under storage either", () => {
    const windows: OpenWindows = {
      inventory: { at: { x: 295, y: 81 }, tab: 'Etc' },
      storage: { at: { x: 0, y: 0 }, tab: 'Equip' },
    };
    const grids = gridsToRead(load('overlap-inventory-over-storage'), windows);
    const inventoryGrid = grids.find((grid) => grid.id === 'inventory Etc')!;
    expect(inventoryGrid.slots).not.toContain(0);
    expect(inventoryGrid.slots).toContain(4);
  });
});

describe('storageAtTop', () => {
  it('sees the handle at the top on the fixtures', () => {
    expect(storageAtTop(load('storage-equip'), { x: 0, y: 0 })).toBe(true);
    expect(storageAtTop(load('storage-use-2'), { x: 0, y: 0 })).toBe(true);
  });

  it('says no without a handle there', () => {
    const scrolled = load('storage-equip');
    for (let y = 130; y < 170; y++) {
      for (let x = 188; x < 200; x++)
        scrolled.data.fill(220, (y * scrolled.width + x) * 4, (y * scrolled.width + x) * 4 + 3);
    }
    expect(storageAtTop(scrolled, { x: 0, y: 0 })).toBe(false);
  });
});

describe('createGridReader', () => {
  const answer: GridResult = { changed: 3, named: null, slots: [] };

  function reader(respond: (read: GridRead) => Promise<GridResult> = async () => answer) {
    const results: GridResult[] = [];
    const errors: unknown[] = [];
    const sent: GridRead[] = [];
    const read = (request: GridRead) => {
      sent.push(request);
      return respond(request);
    };
    const gridReader = createGridReader(
      (_grid, result) => results.push(result),
      (err) => errors.push(err),
      { read },
    );
    return { gridReader, results, errors, sent };
  }
  const settled = () => new Promise((resolve) => setTimeout(resolve));

  it('sends a crop of the grid and reports the result', async () => {
    const { gridReader, results, sent } = reader();
    gridReader.look(frameOf('inventory-use'), inventory());
    await settled();
    expect(sent[0]).toMatchObject({ owner: 'character', tab: 'Use', tooltip: null });
    expect(sent[0].image).toMatchObject({ width: 182, height: 204 });
    expect(results).toEqual([answer]);
  });

  it('sends nothing when the grid looks the same', async () => {
    const { gridReader, sent } = reader();
    const frame = frameOf('inventory-use');
    gridReader.look(frame, inventory());
    await settled();
    gridReader.look(frame, inventory());
    await settled();
    expect(sent).toHaveLength(1);
  });

  it('sends it again when the grid changes', async () => {
    const { gridReader, sent } = reader();
    gridReader.look(frameOf('inventory-use'), inventory());
    await settled();
    gridReader.look(frameOf('inventory-etc'), inventory('Etc'));
    await settled();
    expect(sent.map((read) => read.tab)).toEqual(['Use', 'Etc']);
  });

  it('skips a look while a read is running', async () => {
    let finish = (_result: GridResult) => {};
    const { gridReader, sent } = reader(() => new Promise((resolve) => (finish = resolve)));
    gridReader.look(frameOf('inventory-use'), inventory());
    gridReader.look(frameOf('inventory-etc'), inventory('Etc'));
    await settled();
    expect(sent).toHaveLength(1);
    finish(answer);
  });

  it('reports a failed read, and tries the same grid again', async () => {
    const { gridReader, errors, sent } = reader(async () => {
      throw new Error('no database');
    });
    const frame = frameOf('inventory-use');
    gridReader.look(frame, inventory());
    await settled();
    gridReader.look(frame, inventory());
    await settled();
    expect(errors).toHaveLength(2);
    expect(sent).toHaveLength(2);
  });

  it('reads no slots while a tooltip is open, and sends its title', async () => {
    const { gridReader, sent } = reader();
    gridReader.look(frameOf('inventory-use-tooltip-bronze-arrows'), inventory());
    await settled();
    expect(sent[0].slots).toEqual([]);
    expect(sent[0].tooltip?.slots).toContain(6);
  });

  // The tooltip lies over storage's scrollbar, so the handle can't be seen in this frame.
  const storage: OpenWindows = { inventory: null, storage: { at: { x: 0, y: 0 }, tab: 'Equip' } };

  it("names a slot in storage's own grid, from where the handle last was", async () => {
    const { gridReader, sent } = reader();
    gridReader.look(frameOf('storage-use-2', 600, 360), storage);
    await settled();
    gridReader.look(frameOf('storage-tooltip-cape-scroll', 600, 360), storage);
    await settled();
    const hover = sent.find((read) => read.owner === 'storage' && read.tooltip);
    expect(hover?.slots).toEqual([]);
    expect(hover?.tooltip?.slots).toContain(3);
  });

  it("doesn't trust a tooltip over storage before the handle was ever seen at the top", async () => {
    const { gridReader, sent } = reader();
    gridReader.look(frameOf('storage-tooltip-cape-scroll', 600, 360), storage);
    await settled();
    expect(sent.filter((read) => read.owner === 'storage')).toEqual([]);
  });

  it('skips a grid that runs off the frame', async () => {
    const { gridReader, sent } = reader();
    const windows: OpenWindows = {
      inventory: { at: { x: 200, y: 200 }, tab: 'Use' },
      storage: null,
    };
    gridReader.look(frameOf('inventory-use'), windows);
    await settled();
    expect(sent).toEqual([]);
  });
});
