import { describe, expect, it } from 'vitest';
import type { OwnedItem } from '../shared/types';
import { listingFor, sellPresets, sellRows, suggestedPrice } from './sell-list';

function owned(
  name: string,
  carrying: number,
  stored: number,
  unitPrices: number[],
  npcPrice: number | null = null,
): OwnedItem {
  const count = unitPrices.length;
  return {
    itemId: name.length,
    name,
    carrying,
    stored,
    picture: '',
    category: 'Use',
    soldPrices: [],
    context: {
      itemId: name.length,
      name,
      asking: { count, sellers: count, lastSeen: count > 0 ? new Date() : null },
      unitPrices,
      npcPrice,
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

describe('sellPresets', () => {
  it("offers the suggestion and this week's prices, each per bundle", () => {
    const [row] = sellRows([
      { ...owned('Lemon', 91, 0, [160, 170, 175, 180, 199]), soldPrices: [150, 170] },
    ]);
    expect(sellPresets(row, 1)).toEqual([
      { label: 'Suggested, just under', price: 159 },
      { label: 'Cheapest now', price: 160 },
      { label: 'Typical asking', price: 175 },
      { label: 'Sold for', price: 160 },
    ]);
  });

  it('offers what an NPC pays when nobody listed it this week', () => {
    const [row] = sellRows([owned('Pig Ribbon', 12, 0, [], 40)]);
    expect(sellPresets(row, 1)).toEqual([{ label: 'What an NPC pays, the least', price: 40 }]);
  });

  it('offers nothing when nothing is known', () => {
    const [row] = sellRows([owned('Pig Ribbon', 12, 0, [])]);
    expect(sellPresets(row, 1)).toEqual([]);
  });

  it('prices whole bundles in whole mesos', () => {
    const [row] = sellRows([owned('Arrows', 5000, 0, [0.452, 0.5, 0.5])]);
    expect(sellPresets(row, 100).map((p) => p.price)).toEqual([44, 45, 50]);
  });

  it('says when the suggestion stops at what an NPC pays', () => {
    const [row] = sellRows([owned('Bronze Ore', 1, 0, [18, 19, 20], 20)]);
    expect(sellPresets(row, 1)[0]).toEqual({ label: 'Suggested, what an NPC pays', price: 20 });
  });

  it('says when the suggestion goes by the next listing', () => {
    const [row] = sellRows([owned('Omok Set', 1, 0, [200, 999, 999])]);
    expect(sellPresets(row, 1)[0]).toEqual({ label: 'Suggested, under the next one', price: 990 });
  });
});

describe('listingFor', () => {
  it('sells one at a time from 2 mesos each', () => {
    expect(listingFor(159)).toEqual({ bundle: 1, price: 159 });
    expect(listingFor(2)).toEqual({ bundle: 1, price: 2 });
  });

  it('bundles what sells for less, in the smallest bundle worth 10 mesos', () => {
    expect(listingFor(0.44)).toEqual({ bundle: 100, price: 44 });
    expect(listingFor(1.5)).toEqual({ bundle: 10, price: 15 });
    expect(listingFor(0.01)).toEqual({ bundle: 1000, price: 10 });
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

  // From real scans: 5,052 arrows, the cheapest at 0.452 each.
  it('prices arrows in bundles, and counts only whole bundles', () => {
    const [row] = sellRows([owned('Arrows for Bows', 5052, 0, [0.452, 0.5, 0.5])]);
    expect(row).toMatchObject({ suggested: 0.44, bundle: 100, bundlePrice: 44, worth: 2200 });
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

  it('stops at what an NPC pays: an NPC would pay more than the market', () => {
    const [row] = sellRows([owned('Bronze Ore', 10, 0, [18, 19, 20], 20)]);
    expect(row).toMatchObject({ atNpcPrice: true, cheapest: 18, suggested: 20, worth: 200 });
  });

  it('undercuts as usual when the market is above what an NPC pays', () => {
    const [row] = sellRows([owned('Bronze Ore', 1, 0, [160, 170], 20)]);
    expect(row).toMatchObject({ atNpcPrice: false, suggested: 159 });
  });

  it('stops even at a price whole mesos sell in bundles', () => {
    const [row] = sellRows([owned('Arrows for Bows', 1000, 0, [0.452, 0.5, 0.5], 1)]);
    expect(row).toMatchObject({ atNpcPrice: true, suggested: 1, bundle: 10, bundlePrice: 10 });
  });

  it('suggests nothing from the NPC price alone, with no listings', () => {
    expect(sellRows([owned('Rare', 1, 0, [], 500)])[0]).toMatchObject({ suggested: null });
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
