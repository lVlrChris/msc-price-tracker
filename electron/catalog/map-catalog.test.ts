import { describe, expect, it } from 'vitest';
import { parseMapList } from './map-catalog.js';

describe('parseMapList', () => {
  it('keeps the id, name and street', () => {
    const list = [{ id: 80002003, name: ' Free Market <3> ', streetName: 'Hidden Street' }];
    expect(parseMapList(list)).toEqual([
      { id: 80002003, name: 'Free Market <3>', streetName: 'Hidden Street' },
    ]);
  });

  it('skips entries that do not fit', () => {
    const list = [
      null,
      { id: 'x', name: 'Map', streetName: 'Street' },
      { id: 1, name: '   ', streetName: 'Street' },
      { id: 2, streetName: 'Street' },
      { id: 3, name: 'Map', streetName: 'Street' },
    ];
    expect(parseMapList(list).map((map) => map.id)).toEqual([3]);
  });

  it('rejects anything but a list', () => {
    expect(() => parseMapList({})).toThrow('array');
  });
});
