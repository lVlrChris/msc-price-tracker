import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { GridRead, GridResult } from '../../shared/types';
import { loadCursors } from './game-cursor';
import { createGridReader } from './grid-reader';
import type { OpenWindows } from './grid-watcher';
import { gridsToRead } from './inventory-window';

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
    const [grid] = gridsToRead(inventory());
    expect(grid).toMatchObject({ owner: 'character', tab: 'Use', at: { x: 7, y: 50 } });
    expect(grid.slots).toHaveLength(30);
  });

  it('reads nothing on a tab that is not scanned', () => {
    expect(gridsToRead(inventory(null))).toEqual([]);
  });

  it("reads both of storage's grids, its own with its numbers 1 px higher", () => {
    const windows: OpenWindows = {
      inventory: null,
      storage: { at: { x: 0, y: 0 }, tab: 'Equip' },
    };
    const grids = gridsToRead(windows);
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
    const grids = gridsToRead(windows);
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
    const grids = gridsToRead(windows);
    const inventoryGrid = grids.find((grid) => grid.id === 'inventory Etc')!;
    expect(inventoryGrid.slots).not.toContain(0);
    expect(inventoryGrid.slots).toContain(4);
  });

  it('reads no window missed in this frame, but still keeps clear of it', () => {
    const windows: OpenWindows = {
      inventory: { at: { x: 295, y: 81 }, tab: 'Etc', missed: true },
      storage: { at: { x: 0, y: 0 }, tab: 'Equip' },
    };
    const grids = gridsToRead(windows);
    expect(grids.map(({ id }) => id)).toEqual(['storage', 'storage Equip']);
    expect(grids[1].slots).toEqual([0, 1, 5, 6, 10, 11, 15, 16, 20, 21, 25, 26]);
    expect(gridsToRead({ ...windows, storage: { ...windows.storage!, missed: true } })).toEqual([]);
  });
});

describe('createGridReader', () => {
  const answer: GridResult = { changed: 3, named: null, slots: [], hover: null };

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
    expect(gridReader.look(frameOf('inventory-use'), inventory())).toBe('none');
    await settled();
    expect(sent[0]).toMatchObject({ owner: 'character', tab: 'Use', tooltip: null });
    expect(sent[0].image).toMatchObject({ width: 182, height: 204 });
    expect(results).toEqual([answer]);
  });

  // Near the game window's edge the game pushes a tooltip in. Here Bronze Arrows' box (slot 6) is
  // moved left until its corner points at slot 5.
  it('takes the slot the cursor is on, not the one a pushed tooltip points at', async () => {
    const { gridReader, sent } = reader();
    const windows = inventory();
    gridReader.look(frameOf('inventory-use'), windows);
    await settled();
    const frame = frameOf('inventory-use-tooltip-bronze-arrows');
    const from = 61;
    const to = 25;
    for (let y = 118; y < 230; y++) {
      const row = y * frame.width * 4;
      frame.data.copyWithin(row + to * 4, row + from * 4, row + 207 * 4);
    }
    gridReader.look(frame, windows);
    await settled();
    expect(sent[1].tooltip?.slots).toEqual([6]);
  });

  // Both windows open, storage's scroll hovered: its tooltip starts right beside the inventory.
  it("takes no slot of the inventory for storage's tooltip", async () => {
    const { gridReader, sent } = reader();
    const windows: OpenWindows = {
      inventory: { at: { x: 373, y: 0 }, tab: 'Use' },
      storage: null,
    };
    gridReader.look(new FakeImageData(700, 400) as unknown as ImageData, windows);
    await settled();
    gridReader.look(frameOf('storage-tooltip-over-game', 700, 400), windows);
    await settled();
    expect(sent[1].tooltip?.slots).toEqual([]);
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
    expect(gridReader.look(frameOf('inventory-etc'), inventory('Etc'))).toBeNull();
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
    gridReader.look(frameOf('inventory-use'), inventory());
    await settled();
    const tooltip = frameOf('inventory-use-tooltip-bronze-arrows');
    expect(gridReader.look(tooltip, inventory())).toBe('placed');
    await settled();
    // Sent once: unchanged, it isn't sent again, but the look still sees it.
    expect(gridReader.look(tooltip, inventory())).toBe('placed');
    sent.shift();
    await settled();
    expect(sent[0].slots).toEqual([]);
    expect(sent[0].tooltip?.slots).toContain(6);
  });

  it("doesn't trust a tooltip before the grid's scrollbar was ever seen", async () => {
    const { gridReader, sent } = reader();
    const seen = gridReader.look(frameOf('inventory-use-tooltip-bronze-arrows'), inventory());
    await settled();
    expect(sent).toEqual([]);
    expect(seen).toBe('unplaced'); // the selling view says so
  });

  // The tooltip lies over storage's scrollbar, so the handle can't be seen in this frame.
  const storage: OpenWindows = { inventory: null, storage: { at: { x: 0, y: 0 }, tab: 'Equip' } };

  it("names a slot in storage's own grid, from where it was last seen", async () => {
    const { gridReader, sent } = reader();
    gridReader.look(frameOf('storage-use-2', 600, 360), storage);
    await settled();
    gridReader.look(frameOf('storage-tooltip-cape-scroll', 600, 360), storage);
    await settled();
    const hover = sent.find((read) => read.owner === 'storage' && read.tooltip);
    expect(hover?.slots).toEqual([]);
    expect(hover?.tooltip?.slots).toContain(3);
  });

  it("doesn't trust a tooltip over storage before its scrollbar was ever seen", async () => {
    const { gridReader, sent } = reader();
    const seen = gridReader.look(frameOf('storage-tooltip-cape-scroll', 600, 360), storage);
    await settled();
    expect(sent.filter((read) => read.owner === 'storage')).toEqual([]);
    expect(seen).toBe('unplaced');
  });

  // Kept frames of storage, its own grid scrolled 1 to 4 rows down; your Etc tab beside it at the
  // bottom (1 row down) in 1 and 3, at the top in 2 and 4.
  const storageEtc: OpenWindows = { inventory: null, storage: { at: { x: 0, y: 0 }, tab: 'Etc' } };
  const scrolledStorage = (n: number) => frameOf(`storage-etc-scroll-${n}`, 600, 360);
  const firstSlots = (sent: GridRead[]) => sent.map((read) => [read.owner, read.firstSlot]);

  it('reads a grid at the top, and one that fits on its screen, from slot 0', async () => {
    const { gridReader, sent } = reader();
    gridReader.look(scrolledStorage(2), storageEtc);
    await settled();
    // Storage's own grid is scrolled, and how far a row moves its handle isn't known yet.
    expect(firstSlots(sent)).toEqual([
      ['storage', null],
      ['character', 0],
    ]);
    gridReader.look(frameOf('inventory-use'), inventory());
    await settled();
    expect(sent.at(-1)?.firstSlot).toBe(0);
  });

  it('learns from one scroll step how far each row is, then reads at every step', async () => {
    const { gridReader, sent } = reader();
    for (const n of [1, 2, 3, 4]) {
      gridReader.look(scrolledStorage(n), storageEtc);
      await settled();
    }
    expect(firstSlots(sent)).toEqual([
      // 1: both are scrolled, and main can't say where. 2: storage learnt
      // (a row moves its handle 38 px); your Etc tab is at the top. 3: your Etc tab learnt too (its
      // one row is the whole 152 px).
      ['storage', null],
      ['character', null],
      ['storage', 10],
      ['character', 0],
      ['storage', 15],
      ['character', 5],
      ['storage', 20],
      ['character', 0],
    ]);
  });

  it('reads the Etc tab one row down once it has seen the step', async () => {
    const { gridReader, sent } = reader();
    const etc = inventory('Etc');
    gridReader.look(frameOf('inventory-etc-scroll-top'), etc);
    await settled();
    gridReader.look(frameOf('inventory-etc-scroll-bottom'), etc);
    await settled();
    gridReader.look(frameOf('inventory-etc-scroll-top'), etc);
    await settled();
    expect(sent.map((read) => read.firstSlot)).toEqual([0, 5, 0]);
  });

  it('asks where a tab is that was scrolled before the scan saw a step, then reads it', async () => {
    const { gridReader, sent, results } = reader(async (read) =>
      read.firstSlot === null ? { ...answer, foundAt: 5 } : answer,
    );
    const frame = frameOf('inventory-etc-scroll-bottom');
    gridReader.look(frame, inventory('Etc'));
    await settled();
    expect(sent.map((read) => read.firstSlot)).toEqual([null]);
    expect(results).toEqual([]); // nothing was read yet, so nothing to report
    gridReader.look(frame, inventory('Etc'));
    await settled();
    expect(sent.map((read) => read.firstSlot)).toEqual([null, 5]);
    expect(results).toHaveLength(1);
  });

  it('reads no slots of a scrolled tab that main could not place, and asks once', async () => {
    const { gridReader, sent } = reader();
    const frame = frameOf('inventory-etc-scroll-bottom');
    for (let look = 0; look < 2; look++) {
      gridReader.look(frame, inventory('Etc'));
      await settled();
    }
    expect(sent.map((read) => read.firstSlot)).toEqual([null]);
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
