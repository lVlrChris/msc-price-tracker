import { describe, expect, it } from 'vitest';
import { parseItemList } from './item-catalog.js';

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
