import { describe, expect, it } from 'vitest';
import { buildCatalog, editDistance, matchName, type CatalogItem } from './name-matching.js';

const item = (id: number, name: string, isCash = false): CatalogItem => ({ id, name, isCash });

const catalog = buildCatalog([
  item(2000000, 'Red Potion'),
  item(2070006, 'Wolbi Throwing Stars'),
  item(2070005, 'Ilbi Throwing Stars'),
  item(1002000, 'Blue Bamboo Hat'),
  item(1002001, 'Red Bamboo Hat'),
  item(4000000, 'Squishy Liquid'),
  item(2030001, 'Return Scroll to Lith Harbor'),
  item(2030002, 'Return Scroll to Ellinia'),
  item(2040001, 'Overall Armor DEF Scroll 60%'),
  item(2040000, 'Overall Armor DEF Scroll 10%'),
  item(1040010, 'Red Cloth Vest', true),
  item(1040011, 'Red Cloth Vest'),
  item(2000001, 'Orange Potion'),
  item(2000002, 'Ether'),
]);

describe('matchName', () => {
  it('matches an exact name, ignoring case and extra spaces', () => {
    expect(matchName('red  potion ', false, catalog)).toEqual({
      itemId: 2000000,
      method: 'exact',
      candidates: 1,
    });
  });

  it('prefers the tradable item, then the lowest id, when a name belongs to several', () => {
    expect(matchName('Red Cloth Vest', false, catalog)).toEqual({
      itemId: 1040011,
      method: 'exact',
      candidates: 2,
    });
  });

  it('matches a truncated name by prefix when only one name fits', () => {
    expect(matchName('Return Scroll to Lith...', true, catalog)).toEqual({
      itemId: 2030001,
      method: 'prefix',
      candidates: 1,
    });
  });

  it('leaves a truncated name unmatched when several different names fit', () => {
    expect(matchName('Overall Armor DEF Scroll...', true, catalog)).toBeNull();
    // Also when the visible part has a misread in it.
    expect(matchName('Overall Armor DEF Scrol1...', true, catalog)).toBeNull();
  });

  it('treats a trailing "..." as truncated even without the flag', () => {
    expect(matchName('Return Scroll to Elli...', false, catalog)?.itemId).toBe(2030002);
  });

  it('fixes common misreads with a fuzzy match', () => {
    expect(matchName('Blue Bamhoo Hat', false, catalog)).toEqual({
      itemId: 1002000,
      method: 'fuzzy',
      candidates: 1,
    });
    expect(matchName('Walhi Throwing Stars', false, catalog)?.itemId).toBe(2070006);
    expect(matchName('Squishy Liguid', false, catalog)?.itemId).toBe(4000000);
  });

  it('allows more edits when no other name comes close', () => {
    // A stray character read off the shop border: 2 edits on a 12-character name.
    expect(matchName('Red Potion :', false, catalog)?.itemId).toBe(2000000);
    expect(matchName('Squishy Liquid |', false, catalog)?.itemId).toBe(4000000);
  });

  it('keeps to the tight limit when another name is nearly as close', () => {
    // 2 edits from "Iron Ore", but only 3 from "Iron Orb".
    const nearby = buildCatalog([item(1, 'Iron Ore'), item(2, 'Iron Orb')]);
    expect(matchName('Iron Ore |', false, nearby)).toBeNull();
    expect(matchName('Iron Ore', false, nearby)?.itemId).toBe(1);
  });

  it('fuzzy-matches the visible part of a truncated name with a misread', () => {
    expect(matchName('Return Scroll to Lilh...', true, catalog)?.itemId).toBe(2030001);
  });

  it('leaves short and junk readings unmatched', () => {
    expect(matchName('Etha', false, catalog)).toBeNull();
    expect(matchName('heat', false, catalog)).toBeNull();
    expect(matchName('hMeha', false, catalog)).toBeNull();
    expect(matchName('Re...', true, catalog)).toBeNull();
  });

  it('does not guess between two different names that are equally close', () => {
    // "Bat" is one letter away from both "Hat" and "Cat".
    const tied = buildCatalog([item(1, 'Blue Bamboo Hat'), item(2, 'Blue Bamboo Cat')]);
    expect(matchName('Blue Bamboo Bat', false, tied)).toBeNull();
  });
});

describe('editDistance', () => {
  it('counts single-character edits', () => {
    expect(editDistance('bamhoo', 'bamboo', 5)).toBe(1);
    expect(editDistance('amaoria', 'amoria', 5)).toBe(1);
    expect(editDistance('walhi', 'wolbi', 5)).toBe(2);
  });

  it('stops early once the distance is over the limit', () => {
    expect(editDistance('red potion', 'orange potion', 1)).toBe(2);
  });
});
