import { describe, expect, it } from 'vitest';
import type { SlotMatch } from './icon-matching.js';
import { nextSlot, settleHover, type StoredSlot } from './inventory-slots.js';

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

  it('gives no answer when nothing fits', () => {
    expect(settleHover('xx yy', [{ slot: 3, names }])).toBeNull();
  });
});
