import { describe, expect, it } from 'vitest';
import type { ItemFigures, PriceFigures } from '../../shared/types';
import {
  arrange,
  lootPrice,
  lootRows,
  netGain,
  totalWorth,
  usedPrice,
  type LootRow,
} from './loot-worth';

const none = { count: 0, sellers: 0, lastSeen: null };
const seen = (count: number) => ({ count, sellers: count, lastSeen: new Date() });
const item = (
  figures: Partial<PriceFigures> | null,
  npcPrice: number | null,
  itemId = 4000002,
): ItemFigures => ({
  itemId,
  figures: figures && {
    asking: none,
    sales: none,
    lowestAsking: null,
    medianAsking: null,
    medianSold: null,
    lastKnown: null,
    stacked: false,
    ...figures,
  },
  npcPrice,
});

describe('lootPrice', () => {
  it('is the price the Prices view leads with', () => {
    expect(lootPrice(item({ asking: seen(8), lowestAsking: 60 }, 3))).toEqual({
      each: 60,
      from: 'shop price',
    });
  });

  it('says so when it rests on little', () => {
    const price = lootPrice(item({ asking: seen(1), lowestAsking: 4000 }, null));
    expect(price).toEqual({ each: 4000, from: 'shop price, 1 listing' });
  });

  it('is the last known price when no shop had it this week', () => {
    const lastKnown = { price: 50, at: new Date(2026, 11, 3), sold: false };
    expect(lootPrice(item({ lastKnown }, null))).toEqual({ each: 50, from: 'shop price on 3 Dec' });
  });

  it('is what an NPC pays when that is more, or all there is', () => {
    const npc = { each: 30, from: 'an NPC pays this' };
    expect(lootPrice(item({ asking: seen(8), lowestAsking: 12 }, 30))).toEqual(npc);
    expect(lootPrice(item(null, 30))).toEqual(npc);
  });

  // Real listings, 2026-12-16.
  it('does not believe a lone listing at thousands of times what an NPC pays', () => {
    const snailShell = item({ asking: seen(1), lowestAsking: 14_999 }, 2);
    expect(lootPrice(snailShell)?.each).toBe(2);
    const apple = { price: 11_111_111, at: new Date(), sold: false };
    expect(lootPrice(item({ lastKnown: apple }, 2, 2010000))?.each).toBe(2);
    const arrow = item({ asking: seen(1), lowestAsking: 227_273 }, 0, 2060000);
    expect(lootPrice(arrow)).toBeNull();
  });

  it('does believe what is worth that much: scrolls, rare stars and gear', () => {
    const each = (figures: Partial<PriceFigures>, npc: number, id: number) =>
      lootPrice(item(figures, npc, id))?.each;
    expect(each({ asking: seen(1), lowestAsking: 400_000 }, 1, 2040000)).toBe(400_000);
    expect(each({ sales: seen(3), medianSold: 3_600_000 }, 2500, 2070005)).toBe(3_600_000);
    expect(each({ asking: seen(1), lowestAsking: 500_000 }, 0, 1002000)).toBe(500_000);
    expect(each({ asking: seen(8), lowestAsking: 5 }, 0, 2060000)).toBe(5);
  });

  it('is nothing when an NPC pays nothing and no shop had it', () => {
    expect(lootPrice(item(null, 0))).toBeNull();
    expect(lootPrice(item({}, null))).toBeNull();
  });
});

describe('usedPrice', () => {
  const npc = { each: 15, from: 'an NPC pays this' };

  it('is the shop price when more than one seller backs it', () => {
    const potion = item({ sales: seen(14), medianSold: 139 }, 15);
    expect(usedPrice(potion)).toEqual({ each: 139, from: 'shop price' });
    expect(usedPrice(item({ asking: seen(2), lowestAsking: 130 }, 15))?.each).toBe(130);
  });

  // Real listings, 2026-12-22: three, all of one seller.
  it("is what an NPC pays when it's one seller's price, or an old one", () => {
    const lemon = { asking: { ...seen(3), sellers: 1 }, lowestAsking: 12_999 };
    expect(usedPrice(item(lemon, 15))).toEqual(npc);
    const lastKnown = { price: 123_456, at: new Date(), sold: false };
    expect(usedPrice(item({ lastKnown }, 15))).toEqual(npc);
    expect(usedPrice(item(null, 15))).toEqual(npc);
  });

  it('is nothing when neither is known', () => {
    expect(usedPrice(item(null, null))).toBeNull();
    expect(usedPrice(item({}, 0))).toBeNull();
  });
});

describe('netGain', () => {
  const rows = (...worths: (number | null)[]): LootRow[] =>
    worths.map((worth, i) => ({ itemId: i, name: `${i}`, count: 1, price: null, worth }));
  const session = { loot: { mesos: 898 }, used: [] };

  it('is mesos and loot less what was used, leaving out what has no price', () => {
    expect(netGain(session, rows(3000, 96, 63, null), rows(417, 222, 45))).toBe(3373);
    expect(netGain(session, rows(null), rows(1000, null))).toBe(-102);
    expect(netGain(session, [], [])).toBe(898);
  });

  it("isn't known until both the messages and the quick slots were read", () => {
    expect(netGain({ ...session, loot: null }, [], [])).toBeNull();
    expect(netGain({ ...session, used: null }, rows(10), [])).toBeNull();
  });
});

describe('lootRows', () => {
  const each = (price: number) => ({ each: price, from: 'shop price' });

  it('multiplies, in whole mesos, and leaves an unknown price out of the total', () => {
    const rows = lootRows(
      [
        { itemId: 1, name: 'Arrow for Bow', count: 75 },
        { itemId: 2, name: 'Mushroom Spore', count: 20 },
        { itemId: 3, name: 'Maple Leaf', count: 32 },
        { itemId: null, name: 'Scroll for Ov...', count: 1 },
      ],
      new Map([
        [1, each(0.44)],
        [2, each(30)],
        [3, null],
      ]),
    );
    expect(rows.map((row) => row.worth)).toEqual([33, 600, null, null]);
    expect(totalWorth(rows)).toBe(633);
    expect(totalWorth(rows.slice(2))).toBeNull();
  });
});

describe('arrange', () => {
  const rows = (worths: Record<string, number | null>): LootRow[] =>
    Object.entries(worths).map(([name, worth]) => ({
      itemId: 1,
      name,
      count: 1,
      price: null,
      worth,
    }));
  const names = (worths: Record<string, number | null>, before: string[] = []) =>
    arrange(rows(worths), before).map((row) => row.name);

  it('puts the most valuable first and what has no price last', () => {
    expect(names({ leaf: null, cap: 960, ore: 4000, spore: 600 })).toEqual([
      'ore',
      'cap',
      'spore',
      'leaf',
    ]);
  });

  it('only moves a row up once it is clearly worth more', () => {
    expect(names({ cap: 600, spore: 630 }, ['cap', 'spore'])).toEqual(['cap', 'spore']);
    expect(names({ cap: 600, spore: 690 }, ['cap', 'spore'])).toEqual(['spore', 'cap']);
  });

  it('puts a new row where its worth belongs', () => {
    expect(names({ cap: 960, spore: 600, ore: 4000 }, ['cap', 'spore'])).toEqual([
      'ore',
      'cap',
      'spore',
    ]);
  });

  it('changes nothing when asked again', () => {
    const worths = { a: 100, b: 109, c: 118, d: 131, e: null, f: 50 };
    const once = names(worths, ['f', 'e', 'a', 'b', 'c', 'd']);
    expect(names(worths, once)).toEqual(once);
  });
});
