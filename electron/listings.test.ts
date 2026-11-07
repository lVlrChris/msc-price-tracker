import { describe, expect, it } from 'vitest';
import { pickNewRows, shopMoved, stillSameShop, type Listing } from './listings.js';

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

// Readings from real scans, where one open shop was saved as several visits.
describe('stillSameShop', () => {
  const meba = 'Meba.pan.Earring Crit.glassshoe';

  it('keeps a shop whose seller label is partly covered', () => {
    const visit = { title: meba, seller: 'Soulhate' };
    expect(stillSameShop(visit, { title: meba, seller: 'Soulhaten' })).toBe(true);
    expect(stillSameShop(visit, { title: meba, seller: 'Soulhatei' })).toBe(true);
  });

  it('keeps a shop whose title is misread, by a seller read nearly the same', () => {
    const visit = { title: 'lucky scrolls', seller: 'Olaff' };
    expect(stillSameShop(visit, { title: 'lucky scrol1s', seller: 'Qlaff' })).toBe(true);
  });

  it('sees another shop when both title and seller differ', () => {
    const visit = { title: 'stuff', seller: 'Deadsoll' };
    expect(stillSameShop(visit, { title: 'NX', seller: 'LewdRacc' })).toBe(false);
    expect(stillSameShop({ title: '1', seller: 'Kanny' }, { title: '11', seller: 'Kojin' })).toBe(
      false,
    );
  });

  it("doesn't match on an empty title or seller", () => {
    expect(stillSameShop({ title: '', seller: 'Bean' }, { title: '', seller: 'Flaps' })).toBe(
      false,
    );
    expect(stillSameShop({ title: 'D', seller: '' }, { title: 'cheap', seller: 'Doc' })).toBe(
      false,
    );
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

  describe('with names resolved to items', () => {
    const SABRE = 1302003;
    const LEATHER = 4000021;
    const items: Record<string, number> = {
      Sabre: SABRE,
      Sahre: SABRE, // the same item, misread
      Leather: LEATHER,
      '«weather': LEATHER,
    };
    const itemOf = (name: string) => items[name] ?? null;

    it('treats two readings of one item as the same listing', () => {
      const misread = listing('Sahre', 2999);
      expect(pickNewRows([listing('Sabre', 2999)], [misread], itemOf)).toEqual([]);
    });

    it('still keeps a real extra copy read differently', () => {
      const leather = listing('Leather', 170);
      const misread = listing('«weather', 170);
      expect(pickNewRows([leather], [leather, misread], itemOf)).toEqual([misread]);
    });

    it('records the same item at another price', () => {
      const cheaper = listing('Sahre', 1999);
      expect(pickNewRows([listing('Sabre', 2999)], [cheaper], itemOf)).toEqual([cheaper]);
    });

    it('records two different items at the same price', () => {
      const leather = listing('Leather', 2999);
      expect(pickNewRows([listing('Sabre', 2999)], [leather], itemOf)).toEqual([leather]);
    });

    it('compares a name with no item by its text', () => {
      const cutOff = listing('Overall Armor DEF Scroll...', 999);
      const other = listing('Overall Armor DEX Scroll...', 999);
      expect(pickNewRows([cutOff], [cutOff], itemOf)).toEqual([]);
      expect(pickNewRows([cutOff], [other], itemOf)).toEqual([other]);
    });
  });
});
