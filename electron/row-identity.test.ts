import { describe, expect, it } from 'vitest';
import { buildCatalog, type CatalogItem } from './name-matching.js';
import { identifyRow, listingItem } from './row-identity.js';

const item = (id: number, name: string, isCash = false): CatalogItem => ({ id, name, isCash });

const catalog = buildCatalog([
  item(1, 'Overall Armor DEX Scroll: Intermediate'),
  item(2, 'Overall Armor DEX Scroll: Greater'),
  item(3, 'Overall Armor DEX Scroll: Lesser'),
  item(4, 'Hat HP Scroll: Intermediate'),
  item(5, 'Hat MP Scroll: Intermediate'),
  item(6, 'Hat HP Scroll: Greater'),
  item(10, 'Red Bandana'),
  item(11, 'Blue Bandana'),
  item(30, 'Ink-and-Wash Thought Bubble Ring', true),
  item(31, 'Ink-and-Wash Painting Name Tag Ring', true),
  item(40, 'White Casual Suit'),
  item(41, 'White Casual Suit', true), // the same name under a second id
  item(42, 'White Casual Pants'),
  item(50, 'Evil Skull', true), // maplestory.io has no icon for it
  item(60, 'Meba'),
  item(61, 'Mesa'), // not a real item: a look-alike name for a shared icon
]);

const NO_ICON = new Set([50]);
const identify = (r: { name: string; truncated: boolean; iconIds: number[] }) =>
  identifyRow(r, catalog, (id) => !NO_ICON.has(id));

// Scrolls of one strength share one icon, whatever they raise, as in the game.
const INTERMEDIATE = [1, 4, 5];
const GREATER = [2, 6];

const row = (name: string, iconIds: number[]) => ({
  name,
  truncated: name.endsWith('...'),
  iconIds,
});

describe('identifyRow', () => {
  it('leaves the name to decide when the icon said nothing', () => {
    expect(identify(row('Red Bandana', []))).toEqual({ kind: 'name' });
  });

  it('leaves the name to decide when the icon agrees', () => {
    expect(identify(row('Red Bandana', [10]))).toEqual({ kind: 'name' });
  });

  it('names a scroll cut off before its strength, from the icon group', () => {
    // By name alone this fits Intermediate, Greater and Lesser.
    expect(identify(row('Overall Armor DEX Scroll...', GREATER))).toEqual({
      kind: 'icon',
      itemId: 2,
    });
  });

  it('picks within a group by the visible part of the name', () => {
    // By name alone: HP Intermediate or HP Greater. The icon says Intermediate, which also
    // holds MP, and the name rules that out.
    expect(identify(row('Hat HP Scroll...', INTERMEDIATE))).toEqual({
      kind: 'icon',
      itemId: 4,
    });
  });

  it('gives no item when the visible name fits several of the group', () => {
    expect(identify(row('Ink-and-Wash...', [30, 31]))).toEqual({ kind: 'name' });
  });

  it('disputes a name the icon rules out, instead of picking either', () => {
    expect(identify(row('Blue Bandana', [10]))).toEqual({ kind: 'disputed' });
  });

  it("never disputes an item the matcher has no icon for: it can't be what the icon shows", () => {
    // Seen live: Evil Skull's icon matched a look-alike.
    expect(identify(row('Evil Skull', [10]))).toEqual({ kind: 'name' });
  });

  it('disputes a cut-off name that only fits items outside the icon group', () => {
    expect(identify(row('Overall Armor DEX Scroll: L...', GREATER))).toEqual({
      kind: 'disputed',
    });
  });

  it('gives no item for a name that fits nothing in the group', () => {
    expect(identify(row('Slime Bubble', INTERMEDIATE))).toEqual({ kind: 'name' });
  });

  it('agrees by name when the icon is another id of the same name', () => {
    expect(identify(row('White Casual Suit', [41]))).toEqual({ kind: 'name' });
  });

  it('stores the id the whole catalog prefers for the name, so listings group as one', () => {
    // By name alone: the suit or the pants. The icon is the suit's cash copy.
    expect(identify(row('White Casual...', [41]))).toEqual({
      kind: 'icon',
      itemId: 40,
    });
  });

  it('ignores icon ids the catalog no longer has', () => {
    expect(identify(row('Blue Bandana', [999]))).toEqual({ kind: 'name' });
  });

  it('names a short name misread by two letters when its icon is that item', () => {
    // Seen live, every time: "Meba" read as "hMeha". Too far off for the whole catalog.
    expect(identify(row('hMeha', []))).toEqual({ kind: 'name' });
    expect(identify(row('hMeha', [60]))).toEqual({ kind: 'icon', itemId: 60 });
  });

  it('gives no item for a reading too far from what the icon shows', () => {
    expect(identify(row('hMxyz', [60]))).toEqual({ kind: 'name' });
  });

  it("doesn't pick between icon items a misread is about as close to", () => {
    // "hmeha" is 2 edits from both "meba" and "mesa".
    expect(identify(row('hMeha', [60, 61]))).toEqual({ kind: 'name' });
  });
});

describe('listingItem', () => {
  const byName = { itemId: 10, method: 'fuzzy' as const, candidates: 1 };

  it("saves the name's match, and how it was made", () => {
    expect(listingItem({ kind: 'name' }, byName)).toEqual({ itemId: 10, itemSource: 'fuzzy' });
  });

  it('saves no item when nothing matched the name', () => {
    expect(listingItem({ kind: 'name' }, null)).toEqual({ itemId: null, itemSource: null });
  });

  it('saves the item the icon narrowed the name to', () => {
    expect(listingItem({ kind: 'icon', itemId: 2 }, null)).toEqual({
      itemId: 2,
      itemSource: 'icon',
    });
  });

  it("saves no item for a dispute, not even the name's match", () => {
    expect(listingItem({ kind: 'disputed' }, byName)).toEqual({
      itemId: null,
      itemSource: 'disputed',
    });
  });
});
