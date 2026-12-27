import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import font from './message-font.json';
import { createMessageReader, messageArea, sameText } from './message-reading';

// The message corner (messageArea) of real game frames, with what's on screen, newest first. Some
// have fainter lines still, below what the reader looks for (MIN_OPACITY).
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'messages');
const load = (name: string): PNG =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));
const { frames }: { frames: Record<string, string[]> } = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);

const read = createMessageReader([
  // Cut off in a frame, so its id has to be one in the Use tab.
  { id: 2061000, name: 'Arrows for Crossbows' },
  ...[
    'Mushroom Spore',
    'Mushroom',
    'Squishy Liquid',
    'Squishy Shoes',
    'Iron Ore',
    'Jr. Necki Skin',
    'Arrow for Bow',
    'Firewood',
  ].map((name, i) => ({ id: i + 1, name })),
]);

// Draws a line the way the game does: white on a black shadow, mixed with what's behind it.
type Char = keyof typeof font;
function draw(png: PNG, text: string, row: number, opacity: number) {
  const chars = [...text] as Char[];
  const top = png.height - 16 - row * 14;
  let x = png.width - 6 - chars.reduce((sum, char) => sum + font[char].w, 0);
  const lit = new Set<string>();
  for (const char of chars) {
    font[char].rows.forEach((line, y) =>
      [...line].forEach((pixel, i) => pixel === '#' && lit.add(`${x + font[char].x + i},${y}`)),
    );
    x += font[char].w;
  }
  const mix = (px: number, y: number, colour: number) => {
    const i = ((top + y) * png.width + px) * 4;
    for (let c = 0; c < 3; c++) {
      png.data[i + c] = Math.round(png.data[i + c] * (1 - opacity) + colour * opacity);
    }
  };
  for (const spot of lit) {
    const [px, y] = spot.split(',').map(Number);
    mix(px, y, 255);
    if (y < 12 && !lit.has(`${px + 1},${y + 1}`)) mix(px + 1, y + 1, 0);
  }
}

describe('readMessages', () => {
  it.each(Object.entries(frames))('reads %s', (name, lines) => {
    expect(read(load(name)).map((line) => line.text)).toEqual(lines);
  });

  it('knows a name that was cut off', () => {
    const cut = read(load('party-cut-name')).find((line) => line.text.includes('...'));
    expect(cut).toMatchObject({
      name: 'Arrows for Crossbows',
      itemId: 2061000,
      tab: 'Use',
      listed: true,
    });
  });

  it('says what each line means', () => {
    const [item, , mesos, exp] = read(load('six-lines'));
    expect(item).toMatchObject({ kind: 'item', name: 'Mushroom Spore', amount: 1, tab: 'Etc' });
    expect(mesos).toMatchObject({ kind: 'mesos', amount: 16 });
    expect(exp).toMatchObject({ kind: 'exp', amount: 6, row: 3, sure: true });
  });

  it('sees how far a line has faded', () => {
    const lines = read(load('six-lines'));
    const newest = lines[0];
    const oldest = lines[lines.length - 1];
    expect(newest.opacity).toBeGreaterThan(0.9);
    expect(oldest.opacity).toBeLessThan(newest.opacity / 2);
  });

  it.each([
    'You received EXP (+1234567)',
    'You have gained mesos (+10,890)',
    'Arrow for Bow x500 earned. (Use)',
    'Bonus EXP for PARTY (+38)',
    'Iron Ore x1 has been lost. (Etc)',
    'Jr. Necki Skin x11 earned. (Etc)',
  ])('reads "%s" over stones and grass, fresh and a little faded', (text) => {
    for (const name of ['none-stones', 'none-grass']) {
      for (const opacity of [1, 0.9]) {
        const png = load(name);
        draw(png, text, 2, opacity);
        expect(read(png)).toMatchObject([{ text, row: 2, sure: true }]);
      }
    }
  });

  // What's on screen is the same; the tab it went to says which one it is.
  it.each([
    ['Etc', { name: 'Orange Mushroom Cap', itemId: 4000009 }],
    ['Equip', { name: 'Orange Mushroom T-Shirt', itemId: 1042001 }],
    ['Use', { name: 'Orange Mushro...', itemId: null }],
  ])('tells names cut off to the same text apart by the %s tab', (tab, item) => {
    const readCaps = createMessageReader([
      { id: 4000009, name: 'Orange Mushroom Cap' },
      { id: 1042001, name: 'Orange Mushroom T-Shirt' },
      { id: 2100001, name: 'Orange Mushroom Summoning Sack' },
      { id: 2100002, name: 'Orange Mushroom Summoning Scroll' },
    ]);
    const png = load('none-grass');
    draw(png, `Orange Mushro... x2 earned. (${tab})`, 0, 1);
    expect(readCaps(png)).toMatchObject([{ ...item, tab, amount: 2, sure: true }]);
  });

  // As the game showed it on 2026-12-22, and four times "Pet Equip Jump..." before that.
  it('knows a name that was cut off at a space', () => {
    const readSap = createMessageReader([
      { id: 2012002, name: 'Sap of Ancient Tree' },
      { id: 2048004, name: 'Pet Equip Jump Scroll: Lesser' },
      { id: 2048006, name: 'Pet Equip Jump Scroll: Greater' },
    ]);
    const png = load('none-grass');
    draw(png, 'Sap of Ancient... x1 earned. (Use)', 0, 1);
    draw(png, 'Pet Equip Jump... x1 earned. (Use)', 1, 1);
    expect(readSap(png)).toMatchObject([
      { name: 'Sap of Ancient Tree', itemId: 2012002, amount: 1, sure: true },
      { name: 'Pet Equip Jump...', itemId: null, amount: 1, sure: true }, // one of the two
    ]);
  });

  it("doesn't take a cut name for the only listed item that starts the same, in another tab", () => {
    const readHat = createMessageReader([{ id: 1007499, name: 'Green Mushroom Hat' }]);
    const png = load('none-grass');
    draw(png, 'Green Mushroo... x1 earned. (Etc)', 0, 1);
    draw(png, 'Green Mushroo... x1 earned. (Equip)', 1, 1);
    expect(readHat(png)).toMatchObject([
      { name: 'Green Mushroo...', itemId: null },
      { name: 'Green Mushroom Hat', itemId: 1007499 },
    ]);
  });

  it('takes a cut name for what monsters drop, not for a quest item that starts the same', () => {
    const readSpore = createMessageReader([
      { id: 4031081, name: 'Glowing Mushroom' },
      { id: 4000051, name: 'Glowing Mushroom Spore' },
      { id: 4031086, name: 'Ticket to Ludibrium (Basic)' },
      { id: 4031087, name: 'Ticket to Ludibrium (Regular)' },
    ]);
    const png = load('none-grass');
    draw(png, 'Glowing Mushr... x1 earned. (Etc)', 0, 1);
    draw(png, 'Ticket to Ludibri... x1 earned. (Etc)', 1, 1);
    expect(readSpore(png)).toMatchObject([
      { name: 'Glowing Mushroom Spore', itemId: 4000051, sure: true },
      { name: 'Ticket to Ludibri...', itemId: null, sure: true }, // one of the two
    ]);
  });

  it('spells out a name that is not on the list, and is not sure of it', () => {
    const png = load('none-grass');
    draw(png, 'Orange Mushroom Cap x2 earned. (Etc)', 0, 1);
    const [line] = read(png);
    expect(line).toMatchObject({ amount: 2, listed: false, sure: false });
    expect(sameText(line.name ?? '', 'Orange Mushroom Cap')).toBe(true);
  });
});

describe('messageArea', () => {
  it('is the size of the fixtures', () => {
    const { width, height } = load('six-lines');
    expect(messageArea({ width: 1920, height: 1080 })).toMatchObject({ width, height });
  });
});
