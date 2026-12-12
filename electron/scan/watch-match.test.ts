import { describe, expect, it } from 'vitest';
import type { ShopRow, WatchedItem } from '../../shared/types.js';
import { watchMatch } from './watch-match.js';

function watch(itemId: number, name: string, targetPrice: number | null = null): WatchedItem {
  return {
    itemId,
    name,
    category: 'Use',
    targetPrice,
    note: null,
    addedAt: new Date('2026-10-01'),
  };
}

const bandana = watch(1002357, 'Red Bandana', 900);
const elixir = watch(2000004, 'Elixir'); // no target
const lesserScroll = watch(2040500, 'Overall Armor DEF Scroll 60%');
const greaterScroll = watch(2040501, 'Overall Armor DEF Scroll 100%', 50_000);
const watchlist = [bandana, elixir, lesserScroll, greaterScroll];

// A row as OCR read it, for sale, single item; each test changes what it needs.
function row(name: string, price: number | null, changes: Partial<ShopRow> = {}) {
  return { name, truncated: false, soldOut: false, bundle: null, price, ...changes };
}

describe('watchMatch', () => {
  it('is none for an item not on the watchlist', () => {
    const work = { itemId: 1082000, name: 'Work Gloves' };
    expect(watchMatch(row('Work Gloves', 3999), work, watchlist)).toEqual({ kind: 'none' });
  });

  // From a scan: 638 Kumbi Throwing Stars for 550,000 is one stack, not 638 at 862 each.
  it('prices a throwing star stack whole', () => {
    const kumbi = watch(2070003, 'Kumbi Throwing Stars', 600_000);
    const ref = { itemId: kumbi.itemId, name: kumbi.name };
    expect(watchMatch(row(kumbi.name, 550_000, { bundle: 638 }), ref, [kumbi])).toEqual({
      kind: 'below',
      watch: kumbi,
      unitPrice: 550_000,
    });
  });

  it('is below at or under the target', () => {
    const ref = { itemId: bandana.itemId, name: bandana.name };
    expect(watchMatch(row('Red Bandana', 899), ref, watchlist)).toEqual({
      kind: 'below',
      watch: bandana,
      unitPrice: 899,
    });
    expect(watchMatch(row('Red Bandana', 900), ref, watchlist).kind).toBe('below');
  });

  it('is seen above the target', () => {
    const ref = { itemId: bandana.itemId, name: bandana.name };
    expect(watchMatch(row('Red Bandana', 901), ref, watchlist)).toEqual({
      kind: 'seen',
      watch: bandana,
      unitPrice: 901,
    });
  });

  it('is seen without a target, at any price', () => {
    const ref = { itemId: elixir.itemId, name: elixir.name };
    expect(watchMatch(row('Elixir', 1), ref, watchlist)).toEqual({
      kind: 'seen',
      watch: elixir,
      unitPrice: 1,
    });
  });

  it('compares a bundle per unit: 10 for 500,000 is 50,000 each', () => {
    const ref = { itemId: greaterScroll.itemId, name: greaterScroll.name };
    const bundle = row('Overall Armor DEF Scroll 100%', 500_000, { bundle: 10 });
    expect(watchMatch(bundle, ref, watchlist)).toEqual({
      kind: 'below',
      watch: greaterScroll,
      unitPrice: 50_000,
    });
    const dearer = row('Overall Armor DEF Scroll 100%', 500_010, { bundle: 10 });
    expect(watchMatch(dearer, ref, watchlist)).toEqual({
      kind: 'seen',
      watch: greaterScroll,
      unitPrice: 50_001,
    });
  });

  it('is seen without a price when OCR could not read it', () => {
    const ref = { itemId: bandana.itemId, name: bandana.name };
    expect(watchMatch(row('Red Bandana', null), ref, watchlist)).toEqual({
      kind: 'seen',
      watch: bandana,
      unitPrice: null,
    });
  });

  it('is none for a sold row, even under the target', () => {
    const ref = { itemId: bandana.itemId, name: bandana.name };
    const sold = row('Red Bandana', 500, { soldOut: true });
    expect(watchMatch(sold, ref, watchlist)).toEqual({ kind: 'none' });
  });

  it('is maybe for a cut-off name that fits watched items, listing each', () => {
    const cutOff = row('Overall Armor DEF Scroll...', 40_000, { truncated: true });
    const unknown = { itemId: null, name: cutOff.name };
    expect(watchMatch(cutOff, unknown, watchlist)).toEqual({
      kind: 'maybe',
      watches: [lesserScroll, greaterScroll],
    });
  });

  it('is maybe when OCR misread a letter of the cut-off name', () => {
    const misread = row('Overall Armor DEF Scrol1...', 40_000, { truncated: true });
    const result = watchMatch(misread, { itemId: null, name: misread.name }, watchlist);
    expect(result.kind).toBe('maybe');
  });

  it('is maybe when the dots were read but the cut-off flag was not set', () => {
    const dots = row('Overall Armor DEF Scroll...', 40_000);
    expect(watchMatch(dots, { itemId: null, name: dots.name }, watchlist).kind).toBe('maybe');
  });

  it('is none for a cut-off name that fits no watched item', () => {
    const other = row('Dark Scroll for Cl...', 1_400_000, { truncated: true });
    expect(watchMatch(other, { itemId: null, name: other.name }, watchlist)).toEqual({
      kind: 'none',
    });
  });

  it('is none for a name without an item that is not cut off: no guessing at misreads', () => {
    const misread = row('Red Bandama', 800);
    expect(watchMatch(misread, { itemId: null, name: misread.name }, watchlist)).toEqual({
      kind: 'none',
    });
  });

  it('goes by the item once a tooltip or a unique match knows it, even for a cut-off name', () => {
    const cutOff = row('Overall Armor DEF Scroll...', 40_000, { truncated: true });
    const known = { itemId: greaterScroll.itemId, name: greaterScroll.name };
    expect(watchMatch(cutOff, known, watchlist)).toEqual({
      kind: 'below',
      watch: greaterScroll,
      unitPrice: 40_000,
    });
  });
});
