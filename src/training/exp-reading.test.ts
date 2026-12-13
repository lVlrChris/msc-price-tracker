import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { readExpLine } from './exp-reading';

// Cut from real game frames, with the EXP. label at the same spot in each.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'training');
const LABEL = { x: 8, y: 5 };
const load = (name: string): PNG =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));

type Line = { exp: number | null; percent: number | null };
const expected: { lines: Record<string, Line> } = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);
const lines = Object.entries(expected.lines);

describe('readExpLine', () => {
  it.each(lines.filter(([, line]) => line.exp !== null))('reads %s', (name, { exp, percent }) => {
    expect(readExpLine(load(name), LABEL)).toEqual({ exp, percent });
  });

  it.each(lines.filter(([, line]) => line.exp === null))('reads nothing in %s', (name) => {
    expect(readExpLine(load(name), LABEL)).toBeNull();
  });

  it('reads nothing when the label is a pixel off', () => {
    expect(readExpLine(load('exact-1638'), { x: LABEL.x, y: LABEL.y + 1 })).toBeNull();
  });

  it('reads nothing when something covers a digit', () => {
    const line = load('exact-1638');
    for (let y = LABEL.y + 6; y < LABEL.y + 9; y++) {
      for (let x = LABEL.x + 36; x < LABEL.x + 40; x++) {
        const i = (y * line.width + x) * 4;
        line.data[i] = line.data[i + 1] = line.data[i + 2] = 255;
      }
    }
    expect(readExpLine(line, LABEL)).toBeNull();
  });
});
