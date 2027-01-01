import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Bitmap } from './pixels.js';
import { parseSoldItems, soldItemsLines, soldItemsOpen } from './sold-items.js';

const ORIGIN = { x: 148, y: 65 };
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures');

// As NativeImage gives it: B, G, R, A.
function load(name: string): Bitmap {
  const png = PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));
  const data = new Uint8Array(png.data);
  for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
  return { width: png.width, height: png.height, data };
}

describe('the Sold Items window', () => {
  it('is found beside your shop, with its written rows only', () => {
    const shop = load('own-shop/sold-items');
    expect(soldItemsOpen(shop, ORIGIN)).toBe(true);
    expect(soldItemsLines(shop, ORIGIN)).toHaveLength(2); // one sale, and the totals
  });

  it("isn't there while it's closed, or when something covers it", () => {
    expect(soldItemsOpen(load('shops/own-shop-open'), ORIGIN)).toBe(false);
    const shop = load('own-shop/sold-items');
    for (let x = 500; x < 520; x++)
      shop.data[((ORIGIN.y + 85) * shop.width + ORIGIN.x + x) * 4] = 0;
    expect(soldItemsOpen(shop, ORIGIN)).toBe(false);
  });
});

describe('parseSoldItems', () => {
  it('reads sales and the totals', () => {
    expect(
      parseSoldItems([
        ['One-Handed Sword Attack...', 'Buyer: Along123', 'Number purchased: 1'],
        ['Total Sales / Total Received', '3,999 mesos', '3,880 mesos'],
      ]),
    ).toEqual({
      entries: [{ name: 'One-Handed Sword Attack...', buyer: 'Along123', count: 1 }],
      totals: { sales: 3999, received: 3880 },
    });
  });

  it("leaves out totals that don't fit the 3% fee: one was misread", () => {
    const rows = [['Total Sales / Total Received', '3,999 mesos', '8,880 mesos']];
    expect(parseSoldItems(rows).totals).toBeNull();
    rows[0][2] = '380 mesos';
    expect(parseSoldItems(rows).totals).toBeNull();
  });

  it('leaves out a row it can make nothing of', () => {
    expect(parseSoldItems([['junk', '~', '|']])).toEqual({ entries: [], totals: null });
  });
});
