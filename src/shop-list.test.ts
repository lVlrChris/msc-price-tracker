import { describe, expect, it } from 'vitest';
import type { ShopListItem } from '../shared/types';
import type { SellRow } from './sell-list';
import { newEntry, parseQuantity, shopLines } from './shop-list';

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

  it('gives nothing without a price, or with less than one bundle', () => {
    expect(newEntry(row({ bundlePrice: null }))).toBeNull();
    expect(newEntry(row({ quantity: 40, bundle: 100, bundlePrice: 44 }))).toBeNull();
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
