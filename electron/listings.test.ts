import { describe, expect, it } from 'vitest';
import { pickNewRows, shopMoved, type Listing } from './listings.js';

// A small helper keeps each test focused on what differs.
function listing(name: string, price: number | null, soldOut = false): Listing {
  return { name, bundle: 1, price, rawPrice: `1 for ${price} mesos`, soldOut };
}

const shoes = listing('Squishy Shoes', 12999);
const bow = listing("Cherub's Bow", 29999);
const bubble = listing('Slime Bubble', 69);

describe('shopMoved', () => {
  it('sees a shop in another map or channel', () => {
    expect(shopMoved({ mapId: 1, channel: 18 }, { mapId: 2, channel: 18 })).toBe(true);
    expect(shopMoved({ mapId: 1, channel: 18 }, { mapId: 1, channel: 20 })).toBe(true);
  });

  it('leaves a shop in the same place', () => {
    expect(shopMoved({ mapId: 1, channel: 18 }, { mapId: 1, channel: 18 })).toBe(false);
  });

  it("doesn't count what wasn't known", () => {
    expect(shopMoved({ mapId: null, channel: 18 }, { mapId: 2, channel: null })).toBe(false);
    expect(shopMoved({ mapId: 1, channel: null }, { mapId: null, channel: 18 })).toBe(false);
  });
});

describe('pickNewRows', () => {
  it('keeps everything on the first capture of a visit', () => {
    expect(pickNewRows([], [shoes, bow])).toEqual([shoes, bow]);
  });

  it('keeps nothing when the same capture is seen again', () => {
    expect(pickNewRows([shoes, bow], [shoes, bow])).toEqual([]);
  });

  it('keeps only the newly visible row after scrolling', () => {
    expect(pickNewRows([shoes, bow], [bow, bubble])).toEqual([bubble]);
  });

  it('keeps both of two identical listings', () => {
    expect(pickNewRows([], [bubble, bubble])).toEqual([bubble, bubble]);
  });

  it('does not double identical listings when they scroll back into view', () => {
    expect(pickNewRows([bubble, bubble], [bubble])).toEqual([]);
    expect(pickNewRows([bubble, bubble], [bubble, bubble])).toEqual([]);
  });

  it('records an item turning grey as a sale', () => {
    const soldShoes = listing('Squishy Shoes', 12999, true);
    expect(pickNewRows([shoes], [soldShoes])).toEqual([soldShoes]);
  });

  it('treats a changed price as a new listing', () => {
    const cheaperShoes = listing('Squishy Shoes', 9999);
    expect(pickNewRows([shoes], [cheaperShoes])).toEqual([cheaperShoes]);
  });
});
