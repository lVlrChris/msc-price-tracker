import { describe, expect, it } from 'vitest';
import type { PriceContext, SettledRow } from '../../shared/types';
import {
  addLook,
  cheapestElsewhere,
  NO_STOCK,
  stockOf,
  stockTotal,
  type Stock,
} from './shop-stock';

// A listing by its letter; "B5" is B at another price, "B!" is B sold out, "?" a row under the cursor.
function settled(text: string, slot: number): SettledRow {
  const price = Number(text.replace(/\D/g, '') || 1) * 1000;
  return {
    row: { slot, name: text[0], bundle: 1, price, soldOut: text.endsWith('!') },
    item: { itemId: null, name: text[0] },
    name: text,
    context: null,
  } as unknown as SettledRow;
}

const ENDS = { '^': { top: true, bottom: false }, $: { top: false, bottom: true } };
// Looks at the shop, one after the other: "^A B C D E F" is the top of the list, "B C D E F G$" its
// bottom, and fewer than 6 rows leave empty slots, so the list ends there.
function look(stock: Stock, text: string): Stock {
  const ends = text.startsWith('^')
    ? { ...ENDS['^'], bottom: text.endsWith('$') }
    : text.endsWith('$')
      ? ENDS.$
      : { top: false, bottom: false };
  const names = text.replace(/[$^]/g, '').split(' ');
  return addLook(
    stock,
    {
      rows: names.flatMap((name, slot) => (name === '?' ? [] : [settled(name, slot)])),
      coveredSlots: names.flatMap((name, slot) => (name === '?' ? [slot] : [])),
    },
    ends,
  );
}
function shop(...looks: string[]): string {
  const { rows, complete } = stockOf(looks.reduce(look, NO_STOCK));
  return `${rows.map((row) => row.name).join(' ')}${complete ? ' .' : ''}`;
}

describe('addLook', () => {
  it.each([
    ['a short shop is whole at once', ['^A B C$'], 'A B C .'],
    ['scrolling down', ['^A B C D E F', 'C D E F G H', 'E F G H I J$'], 'A B C D E F G H I J .'],
    ['an empty slot ends the list', ['^A B C D E F', 'C D E F G'], 'A B C D E F G .'],
    ['scrolling up', ['E F G H I J$', 'C D E F G H', '^A B C D E F'], 'A B C D E F G H I J .'],
    ['seeing rows again', ['^A B C D E F', 'B C D E F G$', '^A B C D E F'], 'A B C D E F G .'],
    ['identical listings', ['^A B B C D E', 'B C D E B B', 'C D E B B F$'], 'A B B C D E B B F .'],
    ['a jump leaves a gap', ['^A B C D E F', 'H I J K L M$'], 'A B C D E F H I J K L M'],
    [
      'the gap filled in',
      ['^A B C D E F', 'H I J K L M$', 'E F G H I J'],
      'A B C D E F G H I J K L M .',
    ],
    [
      'the gap filled in from both sides',
      ['^A B C D E F', 'K L M N O P$', 'E F G H I J', 'F G H I J K'],
      'A B C D E F G H I J K L M N O P .',
    ],
    ['a jump up', ['H I J K L M$', '^A B C D E F'], 'A B C D E F H I J K L M'],
  ])('%s', (_, looks, expected) => {
    expect(shop(...looks)).toBe(expected);
  });

  it.each([
    ['added at the end', ['^A B C$', '^A B C D$'], 'A B C D .'],
    ['taken out', ['^A B C D E F', 'B C D E F G$', '^A B D E F G'], 'A B D E F G .'],
    ['taken out further down', ['^A B C D E F', 'C D E F G H$', 'B C D F G H$'], 'A B C D F G H .'],
    ['a new price', ['^A B C D E F', 'B C D E F G$', 'B C5 D E F G$'], 'A B C5 D E F G .'],
    ['a new price at the top', ['^A B C D E F', '^A5 B C D E F'], 'A5 B C D E F'],
    ['all taken out', ['^A B C$', '^'], ' .'],
    ['sold out', ['^A B C$', '^A B! C$'], 'A B! C .'],
  ])('a listing %s', (_, looks, expected) => {
    const last = looks.at(-1)!;
    if (last !== '^') return expect(shop(...looks)).toBe(expected);
    const stock = addLook(look(NO_STOCK, looks[0]), { rows: [], coveredSlots: [] }, ENDS['^']);
    expect(stockOf(stock)).toEqual({ rows: [], complete: true });
  });

  it.each([
    ['stays as it was', ['^A B C D$', '^A ? C D$'], 'A B C D .'],
    ['is missing until it is read', ['^A ? C D$'], 'A C D'],
    ['is read later', ['^A ? C D$', '^A B C D$'], 'A B C D .'],
    ['while scrolling', ['^A B C D E F', 'D ? F G ? I', 'F G H I J K$'], 'A B C D E F G H I J K .'],
    ['all of them change nothing', ['^A B C$', '^? ? ?$'], 'A B C .'],
  ])('a covered row %s', (_, looks, expected) => {
    expect(shop(...looks)).toBe(expected);
  });
});

it('counts what is for sale without what sold out', () => {
  expect(stockTotal([settled('A3', 0), settled('B2!', 1), settled('C4', 2)])).toEqual({
    count: 2,
    sold: 1,
    earns: 7000,
  });
});

describe('cheapestElsewhere', () => {
  const offer = (price: number, unitPrices: number[], more = {}, itemId = 2040001) =>
    ({
      row: { price, bundle: 1, soldOut: false, ...more },
      item: { itemId, name: 'x' },
      context: { unitPrices } as PriceContext,
    }) as SettledRow;

  it.each([
    ['under yours', offer(500, [400, 600]), { price: 400, under: true }],
    ['above yours', offer(500, [501]), { price: 501, under: false }],
    ['the same', offer(500, [500]), { price: 500, under: false }],
    ['not seen', offer(500, []), { price: null, under: false }],
    [
      'a bundle goes by its price each',
      offer(500, [6], { bundle: 100 }),
      { price: 6, under: false },
    ],
    [
      'a stack of stars is one item',
      offer(500, [400], { bundle: 638 }, 2070006),
      { price: 400, under: true },
    ],
    ['sold out', offer(500, [400], { soldOut: true }), null],
  ])('%s', (_, settledRow, expected) => {
    expect(cheapestElsewhere(settledRow)).toEqual(expected);
  });
});
