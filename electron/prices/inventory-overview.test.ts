import { describe, expect, it } from 'vitest';
import { groupSlots, isShopListEntry } from './inventory-overview.js';

const seenAt = new Date('2026-11-04T03:00:00Z');
const slot = (changes: Partial<Parameters<typeof groupSlots>[0][number]>) => ({
  owner: 'character',
  tab: 'Use',
  slot: 0,
  state: 'item',
  itemId: 1,
  name: 'Lemon',
  category: 'Use',
  sharedIds: [],
  quantity: 5,
  picture: 'data:image/png;base64,x',
  seenAt,
  ...changes,
});

describe('groupSlots', () => {
  it('adds up stacks of one item, and keeps carrying and storage apart', () => {
    const { owned } = groupSlots([
      slot({ slot: 0, quantity: 91 }),
      slot({ slot: 1, quantity: 9 }),
      slot({ owner: 'storage', tab: 'All', quantity: 20 }),
    ]);
    expect(owned).toEqual([
      {
        itemId: 1,
        name: 'Lemon',
        carrying: 100,
        stored: 20,
        picture: 'data:image/png;base64,x',
        category: 'Use',
      },
    ]);
  });

  it('keeps different items apart', () => {
    const { owned } = groupSlots([slot({}), slot({ itemId: 2, name: 'Orange' })]);
    expect(owned.map((item) => item.name)).toEqual(['Lemon', 'Orange']);
  });

  it('sets shared-icon and unknown slots aside for a look', () => {
    const { owned, needsLook } = groupSlots([
      slot({ state: 'shared', itemId: null, name: null, sharedIds: [1, 2, 3] }),
      slot({ slot: 1, state: 'unknown', itemId: null, name: null }),
    ]);
    expect(owned).toEqual([]);
    expect(needsLook).toMatchObject([
      { state: 'shared', possible: 3 },
      { state: 'unknown', possible: 0 },
    ]);
  });

  it('counts a stack whose number is not known as nothing, not as a guess', () => {
    const { owned } = groupSlots([slot({ quantity: null })]);
    expect(owned[0].carrying).toBe(0);
  });

  // A stack of throwing stars is one item, sold whole: two slots of them are two to sell.
  it('counts each slot of throwing stars as one, whatever number it shows', () => {
    const kumbi = { itemId: 2070003, name: 'Kumbi Throwing Stars' };
    const { owned } = groupSlots([
      slot({ ...kumbi, quantity: 638 }),
      slot({ ...kumbi, slot: 1, quantity: null }),
      slot({ ...kumbi, owner: 'storage', tab: 'All', quantity: 700 }),
    ]);
    expect(owned[0]).toMatchObject({ carrying: 2, stored: 1 });
  });
});

describe('isShopListEntry', () => {
  it('takes a whole quantity, bundle and price', () => {
    expect(isShopListEntry({ itemId: 1, quantity: 100, bundle: 1, price: 159 })).toBe(true);
    expect(isShopListEntry({ itemId: 1, quantity: 5000, bundle: 100, price: 44 })).toBe(true);
  });

  it('takes a line whose price is not set yet', () => {
    expect(isShopListEntry({ itemId: 1, quantity: 12, bundle: 1, price: null })).toBe(true);
  });

  it.each([
    [{ itemId: 1, quantity: 0, bundle: 1, price: 159 }],
    [{ itemId: 1, quantity: 1.5, bundle: 1, price: 159 }],
    [{ itemId: 1, quantity: 1, bundle: 1, price: -5 }],
    [{ itemId: 'x', quantity: 1, bundle: 1, price: 5 }],
    [{ itemId: 1, quantity: 150, bundle: 100, price: 44 }],
    [{ itemId: 1, quantity: 100, price: 159 }],
    [null],
  ])('refuses %j', (value) => {
    expect(isShopListEntry(value)).toBe(false);
  });
});
