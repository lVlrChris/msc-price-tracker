import { describe, expect, it } from 'vitest';
import type { SlotMatch } from './icon-matching.js';
import {
  hoverBySlots,
  hoverInTab,
  nextSlot,
  settleHover,
  type StoredSlot,
} from './inventory-slots.js';

const lemon = { id: 1, name: 'Lemon', category: 'Use' };
const orange = { id: 2, name: 'Orange', category: 'Use' };
const scrolls = [
  { id: 10, name: 'Earring LUK Scroll: Intermediate', category: 'Use' },
  { id: 11, name: 'Hat HP Scroll: Intermediate', category: 'Use' },
];

const item = (of = lemon): SlotMatch => ({ kind: 'item', item: of, score: 3 });
const shared: SlotMatch = { kind: 'shared', items: scrolls, score: 3 };
const unknown: SlotMatch = { kind: 'unknown' };
const empty: SlotMatch = { kind: 'empty' };

const stored = (changes: Partial<StoredSlot> = {}): StoredSlot => ({
  state: 'item',
  itemId: lemon.id,
  sharedIds: [],
  quantity: 5,
  pixelsKey: 'a',
  ...changes,
});

describe('nextSlot', () => {
  it('stores an item and its quantity', () => {
    expect(nextSlot(null, { match: item(), quantity: 5, pixelsKey: 'a' }, false)).toEqual(stored());
  });

  it('clears a slot that was really seen empty', () => {
    expect(nextSlot(stored(), { match: empty, quantity: null, pixelsKey: 'b' }, false)).toBeNull();
  });

  it('keeps the old reading when something is in the way', () => {
    const before = stored();
    expect(nextSlot(before, { match: unknown, quantity: null, pixelsKey: 'b' }, false)).toBe(
      before,
    );
  });

  it('stores unknown for a slot nothing else is known about, once it looked the same twice', () => {
    const reading = { match: unknown, quantity: null, pixelsKey: 'b' };
    expect(nextSlot(null, reading, true)).toMatchObject({ state: 'unknown', itemId: null });
  });

  it('stores nothing for a new unknown seen once: it can be the cursor', () => {
    expect(nextSlot(null, { match: unknown, quantity: null, pixelsKey: 'b' }, false)).toBeNull();
  });

  it('replaces the reading when another item is in the slot', () => {
    const next = nextSlot(stored(), { match: item(orange), quantity: 2, pixelsKey: 'b' }, false);
    expect(next).toMatchObject({ itemId: orange.id, quantity: 2 });
  });

  it('updates the quantity of the same item', () => {
    const next = nextSlot(stored(), { match: item(), quantity: 4, pixelsKey: 'b' }, false);
    expect(next).toMatchObject({ itemId: lemon.id, quantity: 4 });
  });

  it('keeps the quantity when the number was hidden', () => {
    const next = nextSlot(stored(), { match: item(), quantity: null, pixelsKey: 'b' }, false);
    expect(next).toMatchObject({ itemId: lemon.id, quantity: 5, pixelsKey: 'b' });
  });

  it('brings in no new item without a number: it can be the cursor on an empty slot', () => {
    expect(nextSlot(null, { match: item(), quantity: null, pixelsKey: 'b' }, false)).toBeNull();
    expect(nextSlot(null, { match: shared, quantity: null, pixelsKey: 'b' }, false)).toBeNull();
  });

  it('keeps the old item when another one appears without a number', () => {
    const before = stored();
    const reading = { match: item(orange), quantity: null, pixelsKey: 'b' };
    expect(nextSlot(before, reading, false)).toBe(before);
  });

  it('keeps a name from a tooltip while the pixels stay the same', () => {
    const named = stored({ itemId: scrolls[0].id, pixelsKey: 's' });
    expect(nextSlot(named, { match: shared, quantity: 5, pixelsKey: 's' }, false)).toBe(named);
  });

  it('keeps a name from a tooltip once the cursor has left and the slot looks different', () => {
    const named = stored({ itemId: scrolls[0].id, pixelsKey: 's' });
    const next = nextSlot(named, { match: shared, quantity: 4, pixelsKey: 't' }, false);
    expect(next).toEqual(stored({ itemId: scrolls[0].id, quantity: 4, pixelsKey: 't' }));
  });

  it('keeps the quantity of a name from a tooltip when the number was hidden', () => {
    const named = stored({ itemId: scrolls[0].id, pixelsKey: 's' });
    const next = nextSlot(named, { match: shared, quantity: null, pixelsKey: 't' }, false);
    expect(next).toMatchObject({ state: 'item', itemId: scrolls[0].id, quantity: 5 });
  });

  it('forgets an item whose icon the slot no longer shows', () => {
    const next = nextSlot(stored(), { match: shared, quantity: 4, pixelsKey: 't' }, false);
    expect(next).toMatchObject({ state: 'shared', itemId: null, sharedIds: [10, 11] });
  });
});

describe('settleHover', () => {
  const names = new Map(scrolls.map(({ id, name }) => [name, id]));

  it('names the one slot the title fits', () => {
    const title = 'A:arring LUK Scroll: Intermediate';
    expect(settleHover(title, [{ slot: 3, names }])).toEqual({ slot: 3, itemId: 10 });
  });

  it('skips candidates the title does not fit', () => {
    const other = new Map([['Cape Weapon Def. Scroll: Lesser', 20]]);
    const title = 'A:arring LUK Scroll: Intermediate';
    const candidates = [
      { slot: 3, names },
      { slot: 4, names: other },
    ];
    expect(settleHover(title, candidates)).toEqual({ slot: 3, itemId: 10 });
  });

  it('gives no answer when two neighbouring slots both fit', () => {
    const title = 'Earring LUK Scroll: Intermediate';
    const candidates = [
      { slot: 3, names },
      { slot: 4, names },
    ];
    expect(settleHover(title, candidates)).toBeNull();
  });

  it('names the slot of the right strength next to one of another', () => {
    const lesser = new Map([['Earring LUK Scroll: Lesser', 30]]);
    const greater = new Map([['Earring LUK Scroll: Greater', 40]]);
    const candidates = [
      { slot: 3, names: lesser },
      { slot: 4, names: greater },
    ];
    expect(settleHover('Earring LUK Scroll: Greater', candidates)).toEqual({ slot: 4, itemId: 40 });
  });

  it('gives no answer when nothing fits', () => {
    expect(settleHover('xx yy', [{ slot: 3, names }])).toBeNull();
  });
});

describe('hoverBySlots', () => {
  const orangeSlot = stored({ itemId: orange.id });
  const sharedSlot = stored({ state: 'shared', itemId: null, sharedIds: [10, 11] });
  const unknownSlot = stored({ state: 'unknown', itemId: null });

  it('settles the one filled slot the cursor could be on', () => {
    const slots = [
      { slot: 3, stored: stored() },
      { slot: 4, stored: undefined },
    ];
    expect(hoverBySlots(slots)).toEqual({ slot: 3, itemId: lemon.id });
  });

  it('settles the item when neighbouring slots hold the same one', () => {
    const slots = [
      { slot: 3, stored: stored() },
      { slot: 4, stored: stored() },
    ];
    expect(hoverBySlots(slots)).toEqual({ slot: 3, itemId: lemon.id });
  });

  it('leaves two different items to the title', () => {
    const slots = [
      { slot: 3, stored: stored() },
      { slot: 4, stored: orangeSlot },
    ];
    expect(hoverBySlots(slots)).toBeNull();
  });

  it('leaves shared and unknown slots to the title', () => {
    expect(hoverBySlots([{ slot: 3, stored: sharedSlot }])).toBeNull();
    const slots = [
      { slot: 3, stored: stored() },
      { slot: 4, stored: unknownSlot },
    ];
    expect(hoverBySlots(slots)).toBeNull();
  });

  it('gives no answer with no filled slot', () => {
    expect(hoverBySlots([{ slot: 3, stored: undefined }])).toBeNull();
  });
});

describe('hoverInTab', () => {
  const slot = (slot: number, ...items: [string, number][]) => ({ slot, names: new Map(items) });
  // Part of your Etc tab, 2026-11-28: Topaz Ore in slot 19, its tooltip pushed left onto 16 and 17.
  const tab = [
    slot(16, ['Emerald Ore', 4020004]),
    slot(17, ['Opal Ore', 4020006]),
    slot(19, ['Topaz Ore', 4020007]),
    slot(22, ['Firewood', 4000024]),
    slot(23, ['Firewood', 4000024]),
  ];

  it('names the item anywhere in the tab', () => {
    expect(hoverInTab('5 | Topaz Qre', tab)).toBe(4020007);
  });

  it('names an item in two slots, since only the item is asked', () => {
    expect(hoverInTab('Firewood', tab)).toBe(4000024);
  });

  it('gives no answer for a name two different items share', () => {
    const scrolls = [slot(1, ['Scroll X', 10], ['Scroll Y', 11]), slot(2, ['Scroll X', 12])];
    expect(hoverInTab('Scroll X', scrolls)).toBeNull();
  });

  it('gives no answer when nothing in the tab fits', () => {
    expect(hoverInTab('Red Potion', tab)).toBeNull();
  });
});
