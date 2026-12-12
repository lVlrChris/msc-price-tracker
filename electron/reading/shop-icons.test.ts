import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Point, RgbaImage } from '../../shared/types.js';
import { buildCandidates, type IconItem } from './icon-matching.js';
import { iconStrip, readShopIcons } from './shop-icons.js';

// Real stream frames of shops. The icons are each row's item, every item sharing its icon (the
// scroll groups), and the closest look-alikes by brightness, because the full set is 7,000
// files. The answers come from a run against every icon; each named item was checked against
// the row's name, and the shared ones contain the row's item.
const SHOPS = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'shops');
const ICONS = path.join(SHOPS, 'icons');

type Answer =
  | { slot: number; kind: 'item'; name: string }
  | { slot: number; kind: 'shared'; includes: string; size: number }
  | { slot: number; kind: 'unknown' };

const shops: { origin: Point; shops: Record<string, { origin?: Point }> } = JSON.parse(
  fs.readFileSync(path.join(SHOPS, 'expected.json'), 'utf8'),
);
const answers: Record<string, Answer[]> = JSON.parse(
  fs.readFileSync(path.join(ICONS, 'expected.json'), 'utf8'),
);
const catalog: IconItem[] = JSON.parse(fs.readFileSync(path.join(ICONS, 'catalog.json'), 'utf8'));
const nameOf = new Map(catalog.map((item) => [item.id, item.name]));

function loadImage(file: string): RgbaImage {
  const { width, height, data } = PNG.sync.read(fs.readFileSync(file));
  return { width, height, data };
}

const candidates = buildCandidates(
  catalog.map((item) => ({ item, image: loadImage(path.join(ICONS, `${item.id}.png`)) })),
);

describe('readShopIcons on the shop fixtures', () => {
  it.each(Object.entries(answers))('reads every row of %s', (fixture, wanted) => {
    const frame = loadImage(path.join(SHOPS, `${fixture}.png`));
    const strip = iconStrip(frame, shops.shops[fixture].origin ?? shops.origin);
    expect(strip).not.toBeNull();

    const read = readShopIcons(
      strip!,
      wanted.map((answer) => answer.slot),
      candidates,
      new Map(),
    );
    const got = wanted.map(({ slot }): Answer => {
      const names = [...new Set((read.get(slot) ?? []).map((id) => nameOf.get(id)!))];
      if (names.length === 0) return { slot, kind: 'unknown' };
      if (names.length === 1) return { slot, kind: 'item', name: names[0] };
      const want = wanted.find((answer) => answer.slot === slot);
      const includes =
        want?.kind === 'shared' && names.includes(want.includes) ? want.includes : '';
      return { slot, kind: 'shared', includes, size: names.length };
    });
    expect(got).toEqual(wanted);
  });

  it('remembers a cell by its pixels', () => {
    const fixture = 'clean-jjjj';
    const strip = iconStrip(loadImage(path.join(SHOPS, `${fixture}.png`)), shops.origin)!;
    const cache = new Map<string, number[]>();
    readShopIcons(strip, [0, 1], candidates, cache);
    expect(cache.size).toBe(2);
    // Nothing to match against, so an answer can only come from the cache.
    expect(readShopIcons(strip, [0], [], cache).get(0)).toHaveLength(1);
  });
});

describe('iconStrip', () => {
  it('is null for a shop partly outside the frame', () => {
    const frame = { width: 100, height: 100, data: new Uint8Array(100 * 100 * 4) };
    expect(iconStrip(frame, { x: 50, y: 0 })).toBeNull();
  });
});
