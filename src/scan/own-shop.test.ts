import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Point } from '../../shared/types';
import { isOwnShop } from './own-shop';
import type { Pixels } from '../vision/place-reading';

// Every shop fixture: the visitor's (stream frames and exact ones) and your own.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'shops');

type Expected = { origin: Point; shops: Record<string, { origin?: Point; mine?: boolean }> };
const expected: Expected = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);

function loadFixture(name: string): Pixels {
  const png = PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));
  return { width: png.width, height: png.height, data: Buffer.from(png.data) };
}

const shops = Object.entries(expected.shops).map(
  ([name, shop]) => [name, shop.origin ?? expected.origin, shop.mine ?? false] as const,
);

describe('isOwnShop', () => {
  it.each(shops)('tells whose shop %s is', (name, origin, mine) => {
    expect(isOwnShop(loadFixture(name), origin)).toBe(mine);
  });

  // Before Open Store: SOLD ITEMS is green and OPEN STORE lit. Not in expected.json, which is
  // for shops with rows to read. Cut from session 998 as own-shop-open was from session 932.
  it('finds your shop before you press Open Store', () => {
    const png = PNG.sync.read(
      fs.readFileSync(path.join(FIXTURES, '..', 'own-shop', 'before-open.png')),
    );
    const frame = { width: png.width, height: png.height, data: Buffer.from(png.data) };
    expect(isOwnShop(frame, { x: 148, y: 65 })).toBe(true);
  });

  // The scan asks wherever the shop finder's best spot is, so a spot with no shop must say no,
  // even though the owner's labels (279 light pixels) are closer to dark than the visitor's.
  it('says no where there are no buttons', () => {
    const dark = { width: 200, height: 100, data: Buffer.alloc(200 * 100 * 4) };
    expect(isOwnShop(dark, { x: 0, y: 0 })).toBe(false);
  });
});
