import { describe, expect, it } from 'vitest';
import type { ShopListItem } from '../../shared/types';
import type { SellRow } from './sell-list';
import { newEntry, npcFloor, parseQuantity, shopLines, shopTotal } from './shop-list';

const row = (changes: Partial<SellRow> = {}): SellRow => ({
  itemId: 1,
  name: 'Lemon',
  carrying: 91,
  stored: 0,
  picture: '',
  category: 'Use',
  soldPrices: [],
  context: {
    itemId: 1,
    name: 'Lemon',
    asking: { count: 4, sellers: 2, lastSeen: null },
    unitPrices: [160],
    farBelow: null,
    npcPrice: null,
  },
  quantity: 91,
  cheapest: 160,
  typical: 160,
  soldFor: null,
  suggested: 159,
  bundle: 1,
  bundlePrice: 159,
  worth: 14_469,
  strength: 'low',
  oddlyCheap: false,
  atNpcPrice: false,
  ...changes,
});

const entry = (changes: Partial<ShopListItem> = {}): ShopListItem => ({
  itemId: 1,
  name: 'Lemon',
  quantity: 50,
  bundle: 1,
  price: 159,
  ...changes,
});

describe('shopLines', () => {
  it('works out what a line earns if every bundle sells', () => {
    const [line] = shopLines(
      [entry({ quantity: 5000, bundle: 100, price: 44 })],
      [row({ quantity: 6000, carrying: 6000 })],
    );
    expect(line).toMatchObject({ bundles: 50, earns: 2200, status: 'ready' });
  });

  it('earns nothing it can count until the line has a price', () => {
    expect(shopLines([entry({ price: null })], [row()])[0].earns).toBeNull();
  });

  it('totals the priced lines and counts the others', () => {
    const lines = shopLines(
      [entry({ itemId: 1, price: 100 }), entry({ itemId: 2, price: null })],
      [row({ itemId: 1 }), row({ itemId: 2 })],
    );
    expect(shopTotal(lines)).toEqual({ earns: 5000, unpriced: 1 });
  });

  it('says when you no longer have the item', () => {
    expect(shopLines([entry()], [])[0].status).toBe('gone');
  });

  it('says when you have fewer than the line asks', () => {
    expect(shopLines([entry({ quantity: 100 })], [row()])[0]).toMatchObject({
      status: 'short',
      have: 91,
    });
  });

  it('says when some of it is still in storage', () => {
    const line = shopLines(
      [entry({ quantity: 50 })],
      [row({ carrying: 20, stored: 71, quantity: 91 })],
    )[0];
    expect(line.status).toBe('fetch');
  });
});

describe('newEntry', () => {
  it('starts with everything you have, at the suggested price', () => {
    expect(newEntry(row())).toEqual(entry({ quantity: 91 }));
  });

  it('takes whole bundles only', () => {
    const arrows = row({ quantity: 5052, bundle: 100, bundlePrice: 44, suggested: 0.44 });
    expect(newEntry(arrows)).toMatchObject({ quantity: 5000, bundle: 100, price: 44 });
  });

  it('comes in without a price when nobody listed it this week', () => {
    const unlisted = row({ cheapest: null, suggested: null, bundlePrice: null, worth: null });
    expect(newEntry(unlisted)).toEqual(entry({ quantity: 91, price: null }));
  });

  it('gives nothing with less than one bundle', () => {
    expect(newEntry(row({ quantity: 40, bundle: 100, bundlePrice: 44 }))).toBeNull();
    expect(newEntry(row({ quantity: 0 }))).toBeNull();
  });
});

describe('npcFloor', () => {
  it('gives what an NPC pays for the bundle', () => {
    expect(npcFloor({ bundle: 100, price: 5_000 }, 20)).toEqual({ price: 2_000, under: false });
  });

  it('says when the price is under it', () => {
    expect(npcFloor({ bundle: 1, price: 19 }, 20)).toEqual({ price: 20, under: true });
    expect(npcFloor({ bundle: 1, price: 20 }, 20)).toEqual({ price: 20, under: false });
  });

  it('is never under without a price', () => {
    expect(npcFloor({ bundle: 1, price: null }, 20)).toEqual({ price: 20, under: false });
  });

  it('is null when an NPC pays nothing or the price is unknown', () => {
    expect(npcFloor({ bundle: 1, price: 5 }, 0)).toBeNull();
    expect(npcFloor({ bundle: 1, price: 5 }, null)).toBeNull();
  });
});

describe('parseQuantity', () => {
  it('reads a whole number of items', () => {
    expect(parseQuantity('91', 1)).toBe(91);
    expect(parseQuantity('5,000', 100)).toBe(5000);
  });

  it('refuses what the game would not take', () => {
    expect(parseQuantity('150', 100)).toBeNull();
    expect(parseQuantity('0', 1)).toBeNull();
    expect(parseQuantity('1.5', 1)).toBeNull();
    expect(parseQuantity('lots', 1)).toBeNull();
  });
});
