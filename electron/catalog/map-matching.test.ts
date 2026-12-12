import { describe, expect, it } from 'vitest';
import { barLines, buildMapCatalog, mapFromLines, type MapLines } from './map-matching.js';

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
