import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Point } from '../../shared/types.js';
import { findTooltip, type Bitmap } from './pixels.js';
import { nameLine } from './shop-layout.js';
import { shopReadingKey } from './shop-reading-key.js';

const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'shops');
const expected: { origin: Point; shops: Record<string, { origin?: Point }> } = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);
const originOf = (name: string): Point => expected.shops[name].origin ?? expected.origin;

// PNG files decode to R, G, B, A; the app's frames are B, G, R, A (Windows' order).
function loadFixture(name: string): Bitmap {
  const png = PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));
  const data = Buffer.from(png.data);
  for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
  return { width: png.width, height: png.height, data };
}

// A copy with one pixel set to a colour (B, G, R).
function withPixel(bitmap: Bitmap, x: number, y: number, bgr: [number, number, number]): Bitmap {
  const data = Buffer.from(bitmap.data);
  data.set(bgr, (y * bitmap.width + x) * 4);
  return { ...bitmap, data };
}

const GREY: [number, number, number] = [128, 128, 128];

describe('shopReadingKey', () => {
  const clean = loadFixture('clean-jjjj');
  const origin = originOf('clean-jjjj');
  const key = shopReadingKey(clean, origin);

  it('is the same for the same pixels', () => {
    expect(shopReadingKey(loadFixture('clean-jjjj'), origin)).toBe(key);
  });

  it("doesn't change for a pixel the reading never looks at", () => {
    // Right of the rows' text and their check lines; and above the title.
    expect(shopReadingKey(withPixel(clean, origin.x + 70, origin.y + 105, GREY), origin)).toBe(key);
    expect(shopReadingKey(withPixel(clean, origin.x, origin.y - 60, GREY), origin)).toBe(key);
  });

  it('changes with a pixel of a row it reads', () => {
    const line = nameLine(2);
    const x = origin.x + line.x + 20;
    const y = origin.y + line.y + 5;
    expect(shopReadingKey(withPixel(clean, x, y, GREY), origin)).not.toBe(key);
  });

  it('changes when a row becomes covered', () => {
    // On row 1's white underline, which says nothing covers it.
    const covered = withPixel(clean, origin.x, origin.y + 114, [0, 0, 0]);
    expect(shopReadingKey(covered, origin)).not.toBe(key);
  });

  it('changes with the title of a tooltip that covers no row', () => {
    // The sailor hat's tooltip leaves every row's lines clean: only the tooltip search sees it.
    const name = 'tooltip-sailor-hat';
    const at = originOf(name);
    const frame = loadFixture(name);
    const box = findTooltip(frame, at)!;
    expect(box).not.toBeNull();
    const before = shopReadingKey(frame, at);
    const x = at.x + box.x + 30;
    const y = at.y + box.y + 14; // in the title line
    expect(shopReadingKey(withPixel(frame, x, y, [255, 255, 255]), at)).not.toBe(before);
  });
});
