import { describe, expect, it } from 'vitest';
import type { WatchlistEntry } from '../../shared/types';
import { atOrBelowTarget, orderWatchlist } from './watchlist-order';

// A watched item with no listings and no target; each test sets what it needs.
function entry(name: string, changes: Partial<WatchlistEntry> = {}): WatchlistEntry {
  return {
    itemId: name.length,
    name,
    category: 'Equip',
    targetPrice: null,
    note: null,
    addedAt: new Date('2026-10-01'),
    asking: { count: 0, sellers: 0, lastSeen: null },
    cheapest: null,
    npcPrice: null,
    ...changes,
  };
}

// A cheapest listing at this unit price, seen at `at`.
function listing(unitPrice: number, at = '2026-10-30') {
  return {
    unitPrice,
    price: unitPrice,
    bundleSize: null,
    seller: 'Seller',
    shopTitle: 'Shop',
    mapName: null,
    channel: null,
    at: new Date(at),
  };
}

// Last seen at `at`, with one listing this week.
function seen(at: string) {
  return { count: 1, sellers: 1, lastSeen: new Date(at) };
}

describe('atOrBelowTarget', () => {
  it('is true below the target', () => {
    expect(atOrBelowTarget(entry('A', { targetPrice: 900, cheapest: listing(899) }))).toBe(true);
  });

  it('is true exactly at the target', () => {
    expect(atOrBelowTarget(entry('A', { targetPrice: 900, cheapest: listing(900) }))).toBe(true);
  });

  it('is false above the target', () => {
    expect(atOrBelowTarget(entry('A', { targetPrice: 900, cheapest: listing(901) }))).toBe(false);
  });

  it('is false without a target', () => {
    expect(atOrBelowTarget(entry('A', { cheapest: listing(1) }))).toBe(false);
  });

  it('is false without a listing this week', () => {
    expect(atOrBelowTarget(entry('A', { targetPrice: 900 }))).toBe(false);
  });

  it('compares per unit: 100 for 500,000 is 5,000 each', () => {
    const bundle = { ...listing(5000), price: 500_000, bundleSize: 100 };
    expect(atOrBelowTarget(entry('A', { targetPrice: 5000, cheapest: bundle }))).toBe(true);
  });
});

describe('orderWatchlist', () => {
  const names = (entries: WatchlistEntry[]) => entries.map((e) => e.name);

  it('puts items at or below their target first', () => {
    const pricey = entry('Pricey', {
      targetPrice: 100,
      cheapest: listing(500),
      asking: seen('2026-10-31'),
    });
    const bargain = entry('Bargain', {
      targetPrice: 100,
      cheapest: listing(90),
      asking: seen('2026-10-20'),
    });
    expect(names(orderWatchlist([pricey, bargain]))).toEqual(['Bargain', 'Pricey']);
  });

  it('orders the rest by when they were last seen, newest first', () => {
    const old = entry('Old', { asking: seen('2026-10-20') });
    const recent = entry('Recent', { asking: seen('2026-10-31') });
    const middle = entry('Middle', { asking: seen('2026-10-25') });
    expect(names(orderWatchlist([old, recent, middle]))).toEqual(['Recent', 'Middle', 'Old']);
  });

  it('puts items never seen last', () => {
    const never = entry('Never');
    const once = entry('Once', { asking: seen('2026-09-01') });
    expect(names(orderWatchlist([never, once]))).toEqual(['Once', 'Never']);
  });

  it('orders by name when nothing else tells them apart', () => {
    expect(names(orderWatchlist([entry('Work Gloves'), entry('Blue Bamboo Hat')]))).toEqual([
      'Blue Bamboo Hat',
      'Work Gloves',
    ]);
  });

  it('orders several at-target items by when they were seen too', () => {
    const a = entry('A', { targetPrice: 100, cheapest: listing(50), asking: seen('2026-10-20') });
    const b = entry('B', { targetPrice: 100, cheapest: listing(50), asking: seen('2026-10-30') });
    expect(names(orderWatchlist([a, b]))).toEqual(['B', 'A']);
  });

  it('leaves the array it was given as it was', () => {
    const input = [entry('B'), entry('A')];
    orderWatchlist(input);
    expect(names(input)).toEqual(['B', 'A']);
  });
});
