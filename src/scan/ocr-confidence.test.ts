import { describe, expect, it } from 'vitest';
import type { ShopRow } from '../../shared/types';
import { isUnsure } from './ocr-confidence';

const row = (name: number, price: number, parsed = 1000 as number | null): ShopRow => ({
  slot: 0,
  name: 'Overall Armor LUK Scroll...',
  truncated: true,
  soldOut: false,
  bundle: 1,
  price: parsed,
  rawPrice: '1 for 1,000 mesos',
  confidence: Math.min(name, price),
  priceConfidence: price,
  iconIds: [],
  byIcon: null,
});

describe('isUnsure', () => {
  it.each([
    // name score, price score, name unknown, unsure
    [90, 90, false, false], // read fine
    [50, 90, false, false], // a shaky name a tooltip or the item list settled
    [90, 90, true, true], // read confidently, but no item has that name
    [50, 90, true, true],
    [90, 50, false, true], // knowing the item says nothing about the price
    [90, 50, true, true],
    [70, 70, false, false], // exactly the threshold is fine
  ])('name %i, price %i, name unknown %s: %s', (name, price, nameUnknown, expected) => {
    expect(isUnsure(row(name, price), nameUnknown)).toBe(expected);
  });

  it('is always unsure about a price it could not read', () => {
    expect(isUnsure(row(90, 90, null), false)).toBe(true);
  });
});
