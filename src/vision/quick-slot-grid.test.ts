import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { cutQuickSlots, quickSlotArea } from './quick-slot-grid';

const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'quick-slots');

function load(file: string): ImageData {
  const { width, height, data } = PNG.sync.read(fs.readFileSync(path.join(FIXTURES, file)));
  return { width, height, data: new Uint8ClampedArray(data) } as unknown as ImageData;
}

function paint(image: ImageData, x: number, y: number, width: number, height: number) {
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) {
      image.data.set([250, 250, 250, 255], (row * image.width + column) * 4);
    }
  }
}

describe('quickSlotArea', () => {
  it('is next to the EXP label, and nowhere when that runs off the window', () => {
    const window = { width: 1920, height: 1080 };
    const area = { x: 1216, y: 872, width: 140, height: 136 };
    expect(quickSlotArea({ x: 999, y: 1047 }, window)).toEqual(area);
    expect(quickSlotArea({ x: 1800, y: 1047 }, window)).toBeNull();
    expect(quickSlotArea({ x: 999, y: 100 }, window)).toBeNull();
  });
});

describe('cutQuickSlots', () => {
  it('finds as many rows as the game shows', () => {
    expect(cutQuickSlots(load('three-rows.png'))).toHaveLength(12);
    expect(cutQuickSlots(load('lemons-gone.png'))).toHaveLength(8);
  });

  it('starts with the bottom row, so a slot keeps its place when a row is added', () => {
    const frame = load('three-rows.png');
    const [first] = cutQuickSlots(frame);
    const start = 3 * 34 * frame.width * 4;
    expect([...first.data.subarray(0, 35 * 4)]).toEqual([
      ...frame.data.subarray(start, start + 35 * 4),
    ]);
  });

  it('still finds a row with the cursor over one slot', () => {
    const frame = load('three-rows.png');
    paint(frame, 35, 110, 24, 24);
    expect(cutQuickSlots(frame)).toHaveLength(12);
  });

  it('finds none when they are hidden or covered', () => {
    const frame = load('three-rows.png');
    paint(frame, 0, 60, 140, 76);
    expect(cutQuickSlots(frame)).toEqual([]);
  });
});
