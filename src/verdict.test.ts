import { describe, expect, it } from 'vitest';
import type { PriceContext } from '../shared/types';
import { belowNpcPrice, median, typicalPrice, verdict, withoutPlaceholders } from './verdict';

const seen = new Date('2026-11-01T12:00:00Z');
const context = (
  unitPrices: number[],
  sellers = 3,
  npcPrice: number | null = null,
): PriceContext => ({
  itemId: 4010001,
  name: 'Iron Ore',
  asking: { count: unitPrices.length, sellers, lastSeen: seen },
  unitPrices,
  npcPrice,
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

describe('withoutPlaceholders', () => {
  // The scan that found this: a seller asking 8,888,888,888 so their shop can't sell out.
  it('leaves out a price far above the usual, even when it is half the listings', () => {
    expect(withoutPlaceholders([2_999, 8_888_888_888])).toEqual([2_999]);
  });

  it('keeps prices up to 100 times the usual', () => {
    expect(withoutPlaceholders([800, 1_000, 2_000, 100_000])).toEqual([800, 1_000, 2_000, 100_000]);
    expect(withoutPlaceholders([800, 1_000, 2_000, 100_001])).toEqual([800, 1_000, 2_000]);
  });

  it('keeps a price that is alone: there is nothing to tell it from', () => {
    expect(withoutPlaceholders([1_234_567_890])).toEqual([1_234_567_890]);
    expect(withoutPlaceholders([])).toEqual([]);
  });
});

describe('typicalPrice', () => {
  it('is the median without placeholders', () => {
    expect(typicalPrice([800, 1_000, 2_000, 999_999_999])).toBe(1_000);
    expect(typicalPrice([])).toBeNull();
  });
});

describe('verdict', () => {
  // Median 380 once the placeholder is left out.
  const usual = context([300, 360, 380, 400, 450, 999_999_999]);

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

describe('belowNpcPrice', () => {
  it('is a price under what an NPC pays', () => {
    expect(belowNpcPrice(19, context([], 0, 20))).toBe(true);
  });

  it('needs no other listings: the NPC price is fixed', () => {
    expect(belowNpcPrice(0.5, context([], 0, 1))).toBe(true);
  });

  it('is not the NPC price itself: selling it on earns nothing', () => {
    expect(belowNpcPrice(20, context([], 0, 20))).toBe(false);
  });

  it.each([
    ['no NPC price', null],
    ['an NPC paying nothing', 0],
  ])('never counts with %s', (_case, npcPrice) => {
    expect(belowNpcPrice(0, context([], 0, npcPrice))).toBe(false);
  });

  it('is false without a context', () => {
    expect(belowNpcPrice(1, null)).toBe(false);
  });
});
