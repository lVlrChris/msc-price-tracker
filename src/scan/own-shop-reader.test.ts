import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ScanSession, SettledRow } from '../../shared/types';
import type { ShopFact } from '../game/screen-watcher';
import { createOwnShopReader } from './own-shop-reader';

const scanShop = vi.fn();
const ui = { setStock: vi.fn(), addLog: vi.fn() };
const ORIGIN = { x: 148, y: 65 };
const png = PNG.sync.read(
  fs.readFileSync(
    path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'shops', 'own-shop-open.png'),
  ),
);

beforeEach(() => {
  vi.stubGlobal('window', { shellApi: { scanShop } });
  // Only browsers have ImageData.
  vi.stubGlobal(
    'ImageData',
    class {
      data: Uint8ClampedArray;
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
        this.data = new Uint8ClampedArray(width * height * 4);
      }
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const reader = () => createOwnShopReader({ ui, session: { id: 7 } as ScanSession });
// Your shop on screen, with one pixel changed at `at`, relative to the button image.
function look(at?: { x: number; y: number }): ShopFact {
  const pixels = new ImageData(png.width, png.height);
  pixels.data.set(png.data);
  if (at) pixels.data[((ORIGIN.y + at.y) * png.width + ORIGIN.x + at.x) * 4] ^= 255;
  const region = { x: 0, y: 0, width: png.width, height: png.height };
  return {
    sighting: { whose: 'mine', match: { region, layoutOrigin: ORIGIN } },
    frame: { pixels, capturedAt: new Date() },
  } as unknown as ShopFact;
}
const scanned = (names: string[]) => ({
  rows: names.map(
    (name, slot) =>
      ({ row: { slot, name, bundle: 1, price: 5 }, item: { itemId: null, name } }) as SettledRow,
  ),
  coveredSlots: [],
  warnings: [],
});

it('asks main to read it as yours, and shows what is for sale', async () => {
  scanShop.mockResolvedValue(scanned(['a', 'b', 'c', 'd', 'e', 'f']));
  await reader().read(look());
  expect(scanShop.mock.calls[0][2]).toMatchObject({ mine: true, sessionId: 7, stillOpen: false });
  const [stock] = ui.setStock.mock.lastCall!;
  expect(stock.rows).toHaveLength(6);
  expect(stock.complete).toBe(false); // the scrollbar says there's more below
});

it('reads again only when the list changes, not your character above it', async () => {
  scanShop.mockResolvedValue(scanned(['a', 'b']));
  const own = reader();
  await own.read(look());
  await own.read(look({ x: -90, y: 40 }));
  expect(scanShop).toHaveBeenCalledTimes(1);
  await own.read(look({ x: -50, y: 110 }));
  expect(scanShop).toHaveBeenCalledTimes(2);
  expect(scanShop.mock.calls[1][2]).toMatchObject({ stillOpen: true });
});

it('tries again after a failure, saying so once', async () => {
  scanShop.mockRejectedValue(new Error('busy'));
  const own = reader();
  expect(await own.read(look())).toEqual({ wait: 1000 });
  await own.read(look());
  expect(scanShop).toHaveBeenCalledTimes(2);
  expect(ui.addLog.mock.calls).toEqual([["Couldn't read your shop: busy", 'warn']]);
});

it('forgets it once it closes', async () => {
  scanShop.mockResolvedValue(scanned(['a', 'b']));
  const own = reader();
  await own.read(look());
  own.closed();
  expect(ui.setStock).toHaveBeenLastCalledWith(null);
  await own.read(look());
  expect(scanShop.mock.lastCall![2]).toMatchObject({ stillOpen: false });
});

it('looks as far as the Sold Items window beside it, and keeps what it read there', async () => {
  const soldItems = {
    entries: [{ name: 'a', buyer: 'Ann', count: 1 }],
    totals: { sales: 100, received: 97 },
  };
  scanShop.mockResolvedValueOnce({ ...scanned(['a']), soldItems });
  const own = reader();
  const fact = look();
  // The shop's own part ends well before the window does.
  fact.sighting.match.region.width = 300;
  await own.read(fact);
  const sent = scanShop.mock.calls[0][0];
  expect(sent.width).toBe(Math.min(png.width, ORIGIN.x + 618));
  expect(ui.setStock.mock.lastCall![0].soldItems).toEqual(soldItems);

  // Closed again: what it said still holds.
  scanShop.mockResolvedValueOnce({ ...scanned(['a']), soldItems: null });
  await own.read(look({ x: -50, y: 110 }));
  expect(ui.setStock.mock.lastCall![0].soldItems).toEqual(soldItems);
});
