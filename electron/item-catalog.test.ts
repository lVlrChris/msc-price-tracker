import { describe, expect, it } from 'vitest';
import { parseItemList, parseNpcPrice } from './item-catalog.js';

// The shape maplestory.io sends, trimmed to the fields we read plus one we ignore.
function apiItem(id: number, name: string, overallCategory = 'Use', isCash = false) {
  return { id, name, desc: '', isCash, typeInfo: { overallCategory, category: 'Potion' } };
}

describe('parseItemList', () => {
  it('keeps id, name, category and the cash flag', () => {
    expect(parseItemList([apiItem(2000000, 'Red Potion')])).toEqual([
      { id: 2000000, name: 'Red Potion', category: 'Use', isCash: false },
    ]);
  });

  it('trims spaces around names', () => {
    expect(parseItemList([apiItem(1002000, ' Blue Bandana ', 'Equip')])[0].name).toBe(
      'Blue Bandana',
    );
  });

  it('skips entries that are missing a field or have the wrong type', () => {
    const list = [
      apiItem(2000000, 'Red Potion'),
      { id: 2000001, name: 'No category', isCash: false },
      { ...apiItem(2000002, 'Text id'), id: '2000002' },
      apiItem(2000003, '   '),
      null,
    ];
    expect(parseItemList(list).map((item) => item.id)).toEqual([2000000]);
  });

  it('rejects a response that is not a list', () => {
    expect(() => parseItemList({ error: 'not found' })).toThrow('array');
  });
});

describe('parseNpcPrice', () => {
  it('reads what an NPC pays from metaInfo', () => {
    expect(parseNpcPrice({ id: 2000000, metaInfo: { only: false, price: 5 } })).toBe(5);
  });

  it('keeps 0: an NPC pays nothing for it', () => {
    expect(parseNpcPrice({ metaInfo: { price: 0 } })).toBe(0);
  });

  // From maplestory.io: skin 12000's details have no metaInfo, coupon 5680001's no price.
  it.each([
    ['no metaInfo', { id: 12000 }],
    ['no price', { metaInfo: { only: false } }],
  ])('is 0 with %s, as in the game', (_case, json) => {
    expect(parseNpcPrice(json)).toBe(0);
  });

  it.each([
    ['metaInfo that is not an object', { metaInfo: 'none' }],
    ['a text price', { metaInfo: { price: '5' } }],
    ['a negative price', { metaInfo: { price: -1 } }],
    ['a fraction', { metaInfo: { price: 2.5 } }],
    ['not an object', 'Not found'],
  ])('is null with %s', (_case, json) => {
    expect(parseNpcPrice(json)).toBeNull();
  });
});
