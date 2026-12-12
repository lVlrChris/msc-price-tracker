import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { RgbaImage } from '../../shared/types.js';
import {
  buildCandidates,
  forCategory,
  matchSlot,
  SLOT,
  type Candidate,
  type IconItem,
} from './icon-matching.js';

// Inventory and storage crops from real stream frames. The answers were checked by eye against
// the icons, and some by tooltips. The icons are the fixtures' items plus look-alikes, because
// the full set is 7,000 downloads.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'inventory');

type ExpectedSlot = { row: number; col: number; item: string | null; sharedIcon?: boolean };
type ExpectedGrid = { side?: string; tab: string; x: number; y: number; slots: ExpectedSlot[] };
type Expected = { fixtures: Record<string, { grids: ExpectedGrid[] }> };

const expected: Expected = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);
const catalog: IconItem[] = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'icons', 'catalog.json'), 'utf8'),
);

function loadImage(file: string): RgbaImage {
  const { width, height, data } = PNG.sync.read(fs.readFileSync(file));
  return { width, height, data };
}

const candidates = buildCandidates(
  catalog.map((item) => ({
    item,
    image: loadImage(path.join(FIXTURES, 'icons', `${item.id}.png`)),
  })),
);

const CATEGORIES: Record<string, string> = {
  Equip: 'Equip',
  Use: 'Use',
  'Set Up': 'Setup',
  Etc: 'Etc',
};

const poolFor = (tab: string): Candidate[] =>
  tab === 'All' ? candidates : forCategory(candidates, CATEGORIES[tab]);

// A plain image of one colour, big enough for a slot at (0, 0).
function plainImage(width: number, height: number, rgba: number[]): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return { width, height, data };
}

const item = (id: number, name: string, category = 'Use'): IconItem => ({ id, name, category });

describe('matchSlot on the fixtures', () => {
  const grids = Object.entries(expected.fixtures).flatMap(([fixture, { grids }]) =>
    grids.map((grid) => ({ label: `${fixture} ${grid.side ?? ''}`.trim(), fixture, grid })),
  );

  it.each(grids)('reads every slot of $label', ({ fixture, grid }) => {
    const frame = loadImage(path.join(FIXTURES, `${fixture}.png`));
    const pool = poolFor(grid.tab);
    const answers: Record<string, string | null> = {};
    const wanted: Record<string, string | null> = {};

    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 5; col++) {
        const key = `${row},${col}`;
        const slot = grid.slots.find((s) => s.row === row && s.col === col);
        wanted[key] = !slot
          ? 'empty'
          : slot.sharedIcon
            ? 'shared'
            : slot.item === null
              ? 'unknown'
              : slot.item;

        const match = matchSlot(
          frame,
          grid.x + col * SLOT.pitchX,
          grid.y + row * SLOT.pitchY,
          pool,
        );
        answers[key] = match.kind === 'item' ? match.item.name : match.kind;
      }
    }
    expect(answers).toEqual(wanted);
  });
});

describe('buildCandidates', () => {
  const red = plainImage(26, 26, [200, 0, 0, 255]);

  it('groups items with the same pixels', () => {
    const built = buildCandidates([
      { item: item(1, 'Earring LUK Scroll'), image: red },
      { item: item(2, 'Hat HP Scroll'), image: plainImage(26, 26, [200, 0, 0, 255]) },
      { item: item(3, 'Other'), image: plainImage(26, 26, [0, 200, 0, 255]) },
    ]);
    expect(built.map((candidate) => candidate.items.map((i) => i.id))).toEqual([[1, 2], [3]]);
  });

  it('ignores the colour of fully transparent pixels', () => {
    const built = buildCandidates([
      { item: item(1, 'One'), image: plainImage(26, 26, [10, 20, 30, 0]) },
      { item: item(2, 'Two'), image: plainImage(26, 26, [90, 80, 70, 0]) },
    ]);
    expect(built).toHaveLength(1);
  });
});

describe('forCategory', () => {
  it('keeps only the items of the category, and drops icons left with none', () => {
    const built = buildCandidates([
      { item: item(1, 'Potion', 'Use'), image: plainImage(26, 26, [200, 0, 0, 255]) },
      { item: item(2, 'Ore', 'Etc'), image: plainImage(26, 26, [200, 0, 0, 255]) },
      { item: item(3, 'Leaf', 'Etc'), image: plainImage(26, 26, [0, 200, 0, 255]) },
    ]);
    const use = forCategory(built, 'Use');
    expect(use.map((candidate) => candidate.items.map((i) => i.id))).toEqual([[1]]);
  });
});

describe('matchSlot', () => {
  const background = [224, 223, 212, 255];

  it('calls a slot of plain background empty', () => {
    expect(matchSlot(plainImage(40, 40, background), 0, 0, candidates)).toEqual({ kind: 'empty' });
  });

  it('answers unknown when nothing fits, instead of the closest item', () => {
    const noise = plainImage(40, 40, [255, 0, 255, 255]);
    expect(matchSlot(noise, 0, 0, candidates)).toEqual({ kind: 'unknown' });
  });

  // Recoloured items have the same shape, so brightness can't be what decides. Here the wrong
  // item is even the closer one in brightness.
  it('tells recolours apart by colour', () => {
    const recolours = buildCandidates([
      { item: item(1, 'Green Bandana'), image: plainImage(40, 40, [0, 102, 0, 255]) },
      { item: item(2, 'Red Bandana'), image: plainImage(40, 40, [204, 0, 0, 255]) },
    ]);
    const slot = plainImage(40, 40, [200, 0, 0, 255]);
    expect(matchSlot(slot, 0, 0, recolours)).toMatchObject({
      kind: 'item',
      item: { name: 'Red Bandana' },
    });
  });

  it('keeps close calls as candidates when asked, and only the best one otherwise', () => {
    const recolours = buildCandidates([
      { item: item(1, 'Ruby Staff'), image: plainImage(40, 40, [206, 0, 0, 255]) },
      { item: item(2, 'Garnet Staff'), image: plainImage(40, 40, [196, 0, 0, 255]) },
      { item: item(3, 'Green Staff'), image: plainImage(40, 40, [0, 102, 0, 255]) },
    ]);
    const slot = plainImage(40, 40, [200, 0, 0, 255]);
    expect(matchSlot(slot, 0, 0, recolours)).toMatchObject({
      kind: 'item',
      item: { name: 'Garnet Staff' },
    });
    const close = matchSlot(slot, 0, 0, recolours, 2);
    expect(close.kind === 'shared' && close.items.map((i) => i.name)).toEqual([
      'Garnet Staff',
      'Ruby Staff',
    ]);
  });

  it('answers unknown with no candidates at all', () => {
    expect(matchSlot(plainImage(40, 40, [255, 0, 255, 255]), 0, 0, [])).toEqual({
      kind: 'unknown',
    });
  });
});
