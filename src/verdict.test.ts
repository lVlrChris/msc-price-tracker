import { describe, expect, it } from 'vitest';
import type { PriceContext } from '../shared/types';
import { cheaperThan, median, verdict } from './verdict';

const seen = new Date('2026-11-01T12:00:00Z');
const context = (unitPrices: number[], sellers = 3): PriceContext => ({
  itemId: 4010001,
  name: 'Iron Ore',
  asking: { count: unitPrices.length, sellers, lastSeen: seen },
  unitPrices,
});

describe('median', () => {
  it('is the middle value of an odd count', () => {
    expect(median([1, 2, 100])).toBe(2);
  });

  it('averages the two middle values of an even count', () => {
    expect(median([1, 2, 4, 100])).toBe(3);
  });

  it('is null for no values', () => {
    expect(median([])).toBeNull();
  });
});

describe('cheaperThan', () => {
  const week = [300, 360, 380, 400, 500];

  it.each([
    [250, 1], // under every listing
    [300, 0.8], // ties don't count: four listings cost more
    [390, 0.4],
    [500, 0],
    [9999, 0],
  ])('%i is cheaper than %f of them', (price, expected) => {
    expect(cheaperThan(price, week)).toBe(expected);
  });

  it('has no answer without listings', () => {
    expect(cheaperThan(100, [])).toBeNull();
  });
});

describe('verdict', () => {
  const usual = context([300, 360, 380, 400, 999_999_999]); // median 380

  it.each([
    [304, 'cheap'], // exactly 80%
    [250, 'cheap'],
    [305, 'typical'],
    [380, 'typical'],
    [474, 'typical'],
    [475, 'pricey'], // exactly 125%
    [2000, 'pricey'],
  ] as const)('calls %i %s', (price, expected) => {
    expect(verdict(price, usual)).toBe(expected);
  });

  it('compares per unit: a stack of 100 is judged by its price each', () => {
    const elixirs = context([5000, 5100, 5200, 5300, 5400]);
    expect(verdict(500_000 / 100, elixirs)).toBe('typical');
  });

  it('says nothing with too few listings', () => {
    expect(verdict(100, context([300, 360, 380, 400]))).toBeNull();
  });

  it('says nothing when the listings come from too few sellers', () => {
    expect(verdict(100, context([300, 360, 380, 400, 420], 2))).toBeNull();
  });
});
