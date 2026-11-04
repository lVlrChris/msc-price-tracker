import { describe, expect, it } from 'vitest';
import type { OwnedItem } from '../shared/types';
import { sellRows, suggestedPrice } from './sell-list';

function owned(name: string, carrying: number, stored: number, unitPrices: number[]): OwnedItem {
  const count = unitPrices.length;
  return {
    itemId: name.length,
    name,
    carrying,
    stored,
    context: {
      itemId: name.length,
      name,
      asking: { count, sellers: count, lastSeen: count > 0 ? new Date() : null },
      unitPrices,
    },
  };
}

describe('suggestedPrice', () => {
  it.each([
    [160, 159],
    [28, 27],
    [4000, 3960],
    [1000, 990],
    [12345, 12200],
    [1_500_000, 1_480_000],
  ])('turns a cheapest price of %i into %i', (cheapest, price) => {
    expect(suggestedPrice(cheapest)).toBe(price);
  });

  it('is always under the cheapest price', () => {
    for (const cheapest of [2, 3, 99, 100, 101, 999, 1001, 9999, 10_000, 123_456]) {
      expect(suggestedPrice(cheapest)).toBeLessThan(cheapest);
    }
  });

  it('keeps two decimals for items that sell for less than a meso each', () => {
    expect(suggestedPrice(0.452)).toBe(0.44);
    expect(suggestedPrice(1)).toBe(0.99);
  });

  it('never goes below 0.01', () => {
    expect(suggestedPrice(0.01)).toBe(0.01);
  });

  it('handles a price per unit with a fraction', () => {
    expect(suggestedPrice(5000.01)).toBe(4950);
  });
});

describe('sellRows', () => {
  it('adds up what you carry and what is in storage', () => {
    const [row] = sellRows([owned('Lemon', 91, 9, [160])]);
    expect(row).toMatchObject({ quantity: 100, cheapest: 160, suggested: 159, worth: 15_900 });
  });

  it('puts the best earners first and items without a price last', () => {
    const rows = sellRows([
      owned('Cheap', 1, 0, [100]),
      owned('No price', 500, 0, []),
      owned('Dear', 1, 0, [9000]),
      owned('A little', 2, 0, [100]),
    ]);
    expect(rows.map((row) => row.name)).toEqual(['Dear', 'A little', 'Cheap', 'No price']);
  });

  it('leaves the price out when nothing was listed', () => {
    expect(sellRows([owned('Rare', 1, 0, [])])[0]).toMatchObject({
      cheapest: null,
      suggested: null,
      worth: null,
    });
  });

  it('says low data when there is little to go on, and still suggests a price', () => {
    const [row] = sellRows([owned('Lemon', 1, 0, [160, 170])]);
    expect(row).toMatchObject({ strength: 'low', suggested: 159 });
  });

  // From real scans: 200 next to 999.
  it('warns about a lone cheap listing, and goes by the next one', () => {
    const [row] = sellRows([owned('Omok Set', 1, 0, [200, 999, 999])]);
    expect(row).toMatchObject({ oddlyCheap: true, cheapest: 200, suggested: 990, worth: 990 });
  });

  // From real scans: a cheapest of 28 is far under the median of 52, but it isn't alone.
  it("doesn't warn when the cheapest has company, however far above the rest ask", () => {
    const [row] = sellRows([owned("Pig's Ribbon", 1, 0, [28, 30, 35, 52, 60, 80, 90])]);
    expect(row).toMatchObject({ oddlyCheap: false, suggested: 27 });
  });

  it("doesn't warn with only two listings: either could be the odd one", () => {
    const [row] = sellRows([owned('Thin', 1, 0, [100, 1000])]);
    expect(row.oddlyCheap).toBe(false);
  });
});
