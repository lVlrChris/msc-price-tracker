import { describe, expect, it } from 'vitest';
import type { SlotMatch } from './icon-matching.js';
import {
  findFirstSlot,
  hoverBySlots,
  hoverInTab,
  movedFrom,
  MOVED,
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

  it('drops a name from a tooltip once the items have moved', () => {
    const named = stored({ itemId: scrolls[0].id, pixelsKey: MOVED });
    const next = nextSlot(named, { match: shared, quantity: 1, pixelsKey: 's' }, false);
    expect(next).toMatchObject({ state: 'shared', itemId: null, sharedIds: [10, 11] });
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

// A slot's items by number: one is settled, more share an icon, none is empty.
const holding = (ids: number[]): StoredSlot | null =>
  ids.length === 0
    ? null
    : ids.length === 1
      ? stored({ itemId: ids[0] })
      : stored({ state: 'shared', itemId: null, sharedIds: ids });

describe('movedFrom', () => {
  const [INT, CHAOS, GREATER, POTION] = [[10, 11], [20, 21], [30, 31], [1]];
  // Each slot from 30 on: what it held, and the icon it shows now. A name stays while the icon fits.
  const read = (...slots: [number[], number[]][]) =>
    slots.map(([before, icon], index) => {
      const kept = before.length === 1 && icon.includes(before[0]);
      return {
        slot: 30 + index,
        before: holding(before),
        after: holding(kept ? before : icon),
        icon,
      };
    });

  // The Use tab on 2026-12-31: slot 30's scroll left and the rest moved up. Slot 32's name (11)
  // stayed, on another Intermediate scroll.
  it('sees a gap closed, also over a slot whose icon stayed the same', () => {
    const tab = read(
      [INT, CHAOS],
      [CHAOS, INT],
      [[11], INT],
      [INT, GREATER],
      [GREATER, GREATER],
      [GREATER, POTION],
      [POTION, []],
    );
    expect(movedFrom(tab)).toBe(30);
  });

  it('starts at the first of a row of one icon', () => {
    const tab = read([POTION, POTION], [[10], INT], [[11], INT], [INT, GREATER], [GREATER, []]);
    expect(movedFrom(tab)).toBe(31);
  });

  it.each([
    ['nothing changed', read([[10], INT], [POTION, POTION])],
    ['two items swapped', read([[10], CHAOS], [[20], INT], [[11], INT])],
    ['one was dragged to an empty slot', read([[10], []], [[11], INT], [[], INT])],
    ['one was used up', read([[10], []], [[11], INT])],
    ['one was hovered', read([[10], INT], [INT, INT])],
  ])('is no move when %s', (_name, tab) => {
    expect(movedFrom(tab)).toBeNull();
  });
});

describe('findFirstSlot', () => {
  const tab = new Map(Array.from({ length: 37 }, (_, slot) => [slot, holding([100 + slot])!]));
  const showing = (ids: number[]) => ids.map((id, position) => ({ position, ids: [id] }));
  const from = (first: number) => Array.from({ length: 27 }, (_, i) => 100 + first + i);

  it('finds the stored slots the grid shows', () => {
    expect(findFirstSlot(showing(from(10)), tab, 5)).toBe(10);
  });

  it('still does when a few items have moved up since', () => {
    const shown = from(10).map((id, position) => (position < 20 ? id : id + 1));
    expect(findFirstSlot(showing(shown), tab, 5)).toBe(10);
  });

  it('gives no answer when it fits several places, like a tab of arrows', () => {
    const arrows = new Map(Array.from({ length: 40 }, (_, slot) => [slot, holding([7])!]));
    expect(findFirstSlot(showing(Array(30).fill(7)), arrows, 5)).toBeNull();
  });

  it('gives no answer when little of it is known, or nothing is stored', () => {
    expect(findFirstSlot(showing(from(200)), tab, 5)).toBeNull();
    expect(findFirstSlot(showing(from(10)), new Map(), 5)).toBeNull();
  });
});
