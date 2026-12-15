import { describe, expect, it } from 'vitest';
import {
  parsePriceLine,
  isEmptySlot,
  cleanSellerName,
  cleanTooltipTitle,
  withEnhancementOf,
  withoutEnhancement,
} from './parsing.js';

describe('parsePriceLine', () => {
  it('reads bundle size and price', () => {
    expect(parsePriceLine('1 for 12,999 mesos')).toEqual({ bundle: 1, price: 12999 });
  });

  it('handles prices without thousands separators', () => {
    expect(parsePriceLine('1 for 69 mesos')).toEqual({ bundle: 1, price: 69 });
  });

  it('handles bundles and millions', () => {
    expect(parsePriceLine('100 for 10,000,000 mesos')).toEqual({ bundle: 100, price: 10_000_000 });
  });

  // Real OCR mistake from a test frame: "for" read as "tor" and "4" as "a".
  it('rejects text that only looks like a price line', () => {
    expect(parsePriceLine('1 tor 9a,999')).toBeNull();
  });

  it('rejects an empty line (an empty shop slot)', () => {
    expect(parsePriceLine('')).toBeNull();
  });

  // Real readings that were left unparsed: OCR missed or spaced out the comma.
  it.each([
    ['1 for 44 999 mesos', 1, 44_999],
    ['1 for 44 444 mesos', 1, 44_444],
    ['3 for 44 999 mesos', 3, 44_999],
    ['1 for 24, 555 mesos', 1, 24_555],
    ['1 for 87 654 mesos |', 1, 87_654],
    ['1 for 1 250 000 mesos', 1, 1_250_000],
    ['1for11,111 mesos', 1, 11_111],
  ])('reads %j', (text, bundle, price) => {
    expect(parsePriceLine(text)).toEqual({ bundle, price });
  });

  it('reads spaced digits only in whole groups of three', () => {
    expect(parsePriceLine('1 for 5 0 mesos')).toBeNull();
    expect(parsePriceLine('1 for 44 99 mesos')).toBeNull();
  });
});

describe('isEmptySlot', () => {
  it.each([
    ['|', 95], // real: an empty slot OCR was sure about
    ['\\', 0],
    ['S', 0],
    ['Red Potion', 30], // a real name, but OCR unsure and no price: still junk
  ])('treats %j (confidence %i) with no price as empty', (name, confidence) => {
    expect(isEmptySlot(name, confidence, false)).toBe(true);
  });

  it('keeps a named row whose price line failed', () => {
    expect(isEmptySlot('Dark Suit', 88, false)).toBe(false);
  });

  it('keeps any row with a price', () => {
    expect(isEmptySlot('|', 10, true)).toBe(false);
  });
});

describe('cleanSellerName', () => {
  it('removes extra whitespace', () => {
    expect(cleanSellerName('  Alice  ')).toBe('Alice');
  });

  it('handles empty strings', () => {
    expect(cleanSellerName('')).toBe('');
  });

  it('cleans special characters', () => {
    expect(cleanSellerName(' pixie © ')).toBe('pixie');
  });

  it('does not remove valid characters', () => {
    expect(cleanSellerName('Alice123')).toBe('Alice123');
  });
});

describe('cleanTooltipTitle', () => {
  it('drops the bullet, however OCR read it', () => {
    expect(cleanTooltipTitle('~ Gloves Accuracy Scroll: Greater')).toBe(
      'Gloves Accuracy Scroll: Greater',
    );
    expect(cleanTooltipTitle('+ Return Scroll to Sleepywood')).toBe('Return Scroll to Sleepywood');
    expect(cleanTooltipTitle('“Jr. Necki Skin')).toBe('Jr. Necki Skin');
  });

  it('keeps names that start with a digit', () => {
    expect(cleanTooltipTitle('10 Arrows for Bow')).toBe('10 Arrows for Bow');
  });
});

describe('withoutEnhancement', () => {
  // Real readings of enhanced items' orange titles.
  it('drops the enhancement level, however OCR read the brackets', () => {
    expect(withoutEnhancement("Cat's Eye (+5)")).toBe("Cat's Eye");
    expect(withoutEnhancement('Emerald Earrings {+3}')).toBe('Emerald Earrings');
    expect(withoutEnhancement('Red Whip +5}')).toBe('Red Whip');
  });

  it('keeps names without one', () => {
    expect(withoutEnhancement('Black Pao (M)')).toBe('Black Pao (M)');
    expect(withoutEnhancement('Return Scroll to Sleepywood')).toBe('Return Scroll to Sleepywood');
  });
});

describe('withEnhancementOf', () => {
  it('puts the level a tooltip shows after the name from the item list', () => {
    expect(withEnhancementOf('Emerald Earrlngs {+3}', 'Emerald Earrings')).toBe(
      'Emerald Earrings (+3)',
    );
    expect(withEnhancementOf('Bronze Qre', 'Bronze Ore')).toBe('Bronze Ore');
  });
});
