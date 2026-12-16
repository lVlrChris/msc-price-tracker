import { describe, expect, it } from 'vitest';
import {
  barLines,
  buildMapCatalog,
  mapByName,
  mapFromLines,
  type MapLines,
} from './map-matching.js';

const street = 'Hidden Street';
const maps = buildMapCatalog([
  { id: 80002000, name: 'Free Market Entrance', streetName: street },
  { id: 80002001, name: 'Free Market <1>', streetName: street },
  { id: 80002003, name: 'Free Market <3>', streetName: street },
  { id: 80002008, name: 'Free Market <8>', streetName: street },
  { id: 80002010, name: 'Free Market <10>', streetName: street },
  { id: 10004042, name: 'Over the Wall', streetName: street },
]);

function lines(name: string, check = name, confidence = 90): MapLines {
  return {
    street: { text: street, confidence: 95 },
    name: { text: name, confidence },
    check: { text: check, confidence },
  };
}

describe('mapFromLines', () => {
  it('finds a map by its exact name', () => {
    expect(mapFromLines(lines('Free Market <3>'), maps)).toEqual({
      mapId: 80002003,
      name: 'Free Market <3>',
      rawName: 'Free Market <3>',
    });
  });

  it('forgives a misread letter', () => {
    expect(mapFromLines(lines('Free Varket Entrance'), maps)?.mapId).toBe(80002000);
  });

  it('forgives a misread bracket, which leaves the number alone', () => {
    expect(mapFromLines(lines('Free Market <3'), maps)?.mapId).toBe(80002003);
  });

  it('never changes a number to find a match', () => {
    expect(mapFromLines(lines('Free Market <7>'), maps)).toEqual({
      mapId: null,
      name: 'Free Market <7>',
      rawName: 'Free Market <7>',
    });
  });

  it('tells <1> from <10>', () => {
    expect(mapFromLines(lines('Free Market <10>'), maps)?.mapId).toBe(80002010);
    expect(mapFromLines(lines('Free Market <1>'), maps)?.mapId).toBe(80002001);
  });

  it('leaves the room out when the two reads disagree', () => {
    expect(mapFromLines(lines('Free Market <3>', 'Free Market <8>'), maps)).toEqual({
      mapId: null,
      name: 'Free Market <?>',
      rawName: 'Free Market <?>',
    });
  });

  it('only needs the second read for a numbered map', () => {
    expect(mapFromLines(lines('Over the Wall', 'junk'), maps)?.mapId).toBe(10004042);
  });

  it('keeps the name of a map that is not in the list', () => {
    expect(mapFromLines(lines('Some New Place'), maps)).toEqual({
      mapId: null,
      name: 'Some New Place',
      rawName: 'Some New Place',
    });
  });

  it('gives nothing for a poor reading', () => {
    expect(mapFromLines(lines('rraz plage', 'rraz', 30), maps)).toBeNull();
    expect(mapFromLines(lines(''), maps)).toBeNull();
  });
});

// Maps as the list has them, each with its numbered neighbours.
const numbered = buildMapCatalog([
  { id: 10001004, name: 'Pig Park II', streetName: 'Hidden Street' },
  { id: 10001010, name: 'Henesys Hunting Ground I', streetName: 'Victoria Road' },
  { id: 10001011, name: 'Henesys Hunting Ground II', streetName: 'Victoria Road' },
  { id: 10001012, name: 'Henesys Hunting Ground III', streetName: 'Victoria Road' },
  { id: 10002072, name: 'Tree Dungeon, Forest Up North I', streetName: 'Victoria Road' },
  { id: 10002075, name: 'Tree Dungeon, Forest Up North IV', streetName: 'Victoria Road' },
  { id: 10002076, name: 'Tree Dungeon, Forest Up North V', streetName: 'Victoria Road' },
  { id: 10002080, name: 'Tree Dungeon, Forest Up North VI', streetName: 'Victoria Road' },
  { id: 10002081, name: 'Tree Dungeon, Forest Up North VII', streetName: 'Victoria Road' },
  { id: 10002083, name: 'Tree Dungeon, Forest Up North IX', streetName: 'Victoria Road' },
  { id: 10003020, name: 'L Forest I', streetName: 'Victoria Road' },
  { id: 10003030, name: 'L Forest II', streetName: 'Victoria Road' },
  { id: 10003040, name: 'L Forest III', streetName: 'Victoria Road' },
  { id: 10004042, name: 'Over the Wall', streetName: 'Hidden Street' },
  { id: 10004050, name: 'East Rocky Mountain I', streetName: 'Victoria Road' },
  { id: 10004051, name: 'East Rocky Mountain II', streetName: 'Victoria Road' },
  { id: 10004052, name: 'East Rocky Mountain III', streetName: 'Victoria Road' },
  { id: 10004054, name: 'East Rocky Mountain V', streetName: 'Victoria Road' },
  { id: 10004055, name: 'East Rocky Mountain VI', streetName: 'Victoria Road' },
  { id: 10004056, name: 'East Rocky Mountain VII', streetName: 'Victoria Road' },
  { id: 10004111, name: 'The Burnt Land I', streetName: 'Warning Street' },
  { id: 10004112, name: 'The Burnt Land II', streetName: 'Warning Street' },
  { id: 10004113, name: 'The Burnt Land III', streetName: 'Warning Street' },
  { id: 10004114, name: 'The Burnt Land IV', streetName: 'Warning Street' },
  { id: 10004115, name: 'The Burnt Land V', streetName: 'Warning Street' },
  { id: 10005060, name: 'Ant Tunnel I', streetName: 'Dungeon' },
  { id: 10005061, name: 'Ant Tunnel II', streetName: 'Dungeon' },
  { id: 10005062, name: 'Ant Tunnel III', streetName: 'Dungeon' },
  { id: 10005063, name: 'Ant Tunnel IV', streetName: 'Dungeon' },
  { id: 10005101, name: 'Sanctuary Entrance I', streetName: 'Dungeon' },
  { id: 10005102, name: 'Sanctuary Entrance II', streetName: 'Dungeon' },
  { id: 10005103, name: 'Sanctuary Entrance III', streetName: 'Dungeon' },
  { id: 1003, name: 'Mushroom Garden', streetName: 'Rainbow Street' },
  { id: 10001021, name: 'Mushroom Garden', streetName: 'Hidden Street' },
]);

// Names as the minimap's OCR read them, and the map each one is.
const READ_AS: [street: string, read: string, name: string, mapId: number][] = [
  ['Warning Street', 'The Burnt Land |', 'The Burnt Land I', 10004111],
  ['Warning Street', 'The Burnt Land lll', 'The Burnt Land III', 10004113],
  ['Dungeon', 'Ant Tunnel |', 'Ant Tunnel I', 10005060],
  ['Dungeon', 'Ant Tunnel lI', 'Ant Tunnel II', 10005061],
  ['Victoria Road', 'East Rocky Mountain |', 'East Rocky Mountain I', 10004050],
  ['Victoria Road', 'East Rocky Mountain lll', 'East Rocky Mountain III', 10004052],
  ['Victoria Road', 'East Rocky Mountain Vi', 'East Rocky Mountain VI', 10004055],
  ['Victoria Road', 'L Forest lll', 'L Forest III', 10003040],
  [
    'Victoria Road',
    'Tree Dungeon, Forest Up North Vl',
    'Tree Dungeon, Forest Up North VI',
    10002080,
  ],
  ['Victoria Road', 'Henesys Hunting Ground |', 'Henesys Hunting Ground I', 10001010],
  ['Hidden Street', 'Pig Park ll', 'Pig Park II', 10001004],
];

describe('maps that end in a Roman numeral', () => {
  function read(streetName: string, name: string, check = name) {
    const line = (text: string) => ({ text, confidence: 90 });
    return mapFromLines(
      { street: line(streetName), name: line(name), check: line(check) },
      numbered,
    );
  }

  it.each(READ_AS)('%s: reads "%s" as %s', (streetName, name, mapName, mapId) => {
    expect(read(streetName, name)).toEqual({ mapId, name: mapName, rawName: name });
  });

  it('still forgives a misread letter in the rest of the name', () => {
    expect(read('Warning Street', 'The Burmt Land lll')?.mapId).toBe(10004113);
  });

  it('joins strokes read with a gap between them', () => {
    expect(read('Dungeon', 'Ant Tunnel l l')?.mapId).toBe(10005061);
  });

  it('never takes a neighbour for a numeral that is not in the list', () => {
    expect(read('Hidden Street', 'Pig Park |')?.mapId).toBeNull();
    expect(read('Hidden Street', 'Pig Park lll')?.mapId).toBeNull();
    expect(read('Warning Street', 'The Burnt Land Vl')?.mapId).toBeNull();
  });

  it('does not guess a numeral that was not read', () => {
    expect(read('Dungeon', 'Ant Tunnel')?.mapId).toBeNull();
  });

  it('keeps the name of a numbered map that is not in the list', () => {
    expect(read('Dungeon', 'Forgotten Entrance lll')).toEqual({
      mapId: null,
      name: 'Forgotten Entrance lll',
      rawName: 'Forgotten Entrance lll',
    });
  });

  it('leaves the numeral out when the second read shows another one', () => {
    expect(read('Dungeon', 'Ant Tunnel ll', 'Ant Tunnel lll')).toEqual({
      mapId: null,
      name: 'Ant Tunnel ?',
      rawName: 'Ant Tunnel ?',
    });
  });

  it('ignores a second read that shows no numeral', () => {
    expect(read('Dungeon', 'Ant Tunnel ll', 'junk')?.mapId).toBe(10005061);
  });

  it('only counts strokes that are a word of their own', () => {
    expect(read('Hidden Street', 'Over the Wall')?.mapId).toBe(10004042);
  });
});

describe('mapByName', () => {
  it.each(READ_AS)('without its street (%s), finds "%s" as %s', (_street, name, _name, mapId) => {
    expect(mapByName(name, numbered)).toBe(mapId);
  });

  it('needs every letter to be right', () => {
    expect(mapByName('The Burmt Land lll', numbered)).toBeNull();
    expect(mapByName('Forgotten Entrance lll', numbered)).toBeNull();
  });

  it('leaves a name that several maps share', () => {
    expect(mapByName('Mushroom Garden', numbered)).toBeNull();
  });
});

describe('barLines', () => {
  const read = (text: string, confidence = 90) => ({ text, confidence });

  it('splits the minimized minimap at its colon', () => {
    const bar = barLines(
      read('Hidden Street : Free Market <3>'),
      read('Hidden Street : Free Market <3>'),
    );
    expect(bar).toEqual({
      street: read('Hidden Street'),
      name: read('Free Market <3>'),
      check: read('Free Market <3>'),
    });
    expect(mapFromLines(bar, maps)?.mapId).toBe(80002003);
  });

  it('still finds the map when the colon is lost', () => {
    const bar = barLines(
      read('Hidden Street Free Market <10>'),
      read('Hidden Street Free Market <10>'),
    );
    expect(bar.street.text).toBe('');
    expect(mapFromLines(bar, maps)?.mapId).toBe(80002010);
  });

  it('leaves the number out when the two cuts disagree on it', () => {
    const bar = barLines(
      read('Hidden Street : Free Market <3>'),
      read('Hidden Street : Free Market <8>'),
    );
    expect(mapFromLines(bar, maps)).toEqual({
      mapId: null,
      name: 'Free Market <?>',
      rawName: 'Free Market <?>',
    });
  });
});
