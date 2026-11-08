import { describe, expect, it } from 'vitest';
import type { ShopReading, ShopRow } from '../shared/types';
import { coveredRows, rememberRows } from './slot-memory';

const row = (slot: number, name: string, price: number | null = 1000): ShopRow => ({
  slot,
  name,
  truncated: false,
  soldOut: false,
  bundle: 1,
  price,
  rawPrice: price === null ? '1,0?0' : String(price),
  confidence: 90,
  priceConfidence: 90,
  iconIds: [],
  byIcon: null,
});

const reading = (rows: ShopRow[], coveredSlots: number[] = [], seller = 'Bob'): ShopReading => ({
  title: 'Cheap stuff',
  seller,
  rows,
  coveredSlots,
  tooltip: null,
});

// Bob's shop, read once with nothing covered.
const memory = rememberRows(null, reading([row(0, 'Elixir'), row(1, 'Scroll'), row(2, 'Wand')]));

// What the panel can show in the covered slots after this reading arrives.
const shownAfter = (next: ShopReading) => coveredRows(next, rememberRows(memory, next));

describe('coveredRows', () => {
  it('keeps a hovered row from an earlier reading', () => {
    const next = reading([row(0, 'Elixir'), row(2, 'Wand')], [1]);
    expect(shownAfter(next).map((r) => r.name)).toEqual(['Scroll']);
  });

  it('keeps it through more readings of the same covered shop', () => {
    const next = reading([row(0, 'Elixir'), row(2, 'Wand')], [1]);
    const again = rememberRows(rememberRows(memory, next), next);
    expect(coveredRows(next, again).map((r) => r.name)).toEqual(['Scroll']);
  });

  it('forgets everything after a scroll: the hidden row is another listing now', () => {
    expect(shownAfter(reading([row(0, 'Ore'), row(2, 'Elixir')], [1]))).toEqual([]);
  });

  it('treats a row that sold as a change too', () => {
    const sold = { ...row(0, 'Elixir'), soldOut: true };
    expect(shownAfter(reading([sold, row(2, 'Wand')], [1]))).toEqual([]);
  });

  it("doesn't carry rows over to another seller's shop", () => {
    const next = reading([row(0, 'Elixir'), row(2, 'Wand')], [1], 'Alice');
    expect(shownAfter(next)).toEqual([]);
  });

  it('knows nothing about a slot it never saw', () => {
    const next = reading([row(0, 'Elixir'), row(1, 'Scroll'), row(2, 'Wand')], [3]);
    expect(shownAfter(next)).toEqual([]);
  });

  it('tells unread prices apart by what OCR read', () => {
    const unread = rememberRows(null, reading([row(0, 'Elixir', null), row(1, 'Scroll')]));
    const reread = { ...row(0, 'Elixir', null), rawPrice: '2,0?0' };
    const next = reading([reread], [1]);
    expect(coveredRows(next, rememberRows(unread, next))).toEqual([]);
  });

  it('keeps rows when every row of the shop is covered', () => {
    expect(shownAfter(reading([], [0, 1, 2])).map((r) => r.slot)).toEqual([0, 1, 2]);
  });
});
