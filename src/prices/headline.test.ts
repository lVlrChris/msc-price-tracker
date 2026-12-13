import { describe, expect, it } from 'vitest';
import type { DataCounts, PriceFigures } from '../../shared/types';
import { countLabel, headline } from './headline';

const seen = new Date('2026-11-01T12:00:00Z');
const counts = (count: number, sellers: number): DataCounts => ({
  count,
  sellers,
  lastSeen: count > 0 ? seen : null,
});
const figures = (changes: Partial<PriceFigures>): PriceFigures => ({
  asking: counts(0, 0),
  sales: counts(0, 0),
  lowestAsking: null,
  medianAsking: null,
  medianSold: null,
  lastKnown: null,
  stacked: false,
  ...changes,
});

describe('headline', () => {
  it('leads with the sold price once there are enough sales', () => {
    const h = headline(
      figures({
        asking: counts(20, 8),
        lowestAsking: 320,
        sales: counts(10, 6),
        medianSold: 297,
      }),
    );
    expect(h).toEqual({ kind: 'sold', price: 297, counts: counts(10, 6), strength: 'enough' });
  });

  it('leads with the cheapest asking price when sales are too few', () => {
    const h = headline(
      figures({ asking: counts(2, 1), lowestAsking: 900, sales: counts(3, 3), medianSold: 800 }),
    );
    expect(h).toEqual({ kind: 'asking', price: 900, counts: counts(2, 1), strength: 'low' });
  });

  it('leads with recent sales when nothing is for sale', () => {
    const h = headline(figures({ sales: counts(1, 1), medianSold: 520000 }));
    expect(h).toEqual({ kind: 'sold', price: 520000, counts: counts(1, 1), strength: 'low' });
  });

  it('falls back to the last known price when nothing is recent', () => {
    const lastKnown = { price: 2200, at: seen, sold: false };
    expect(headline(figures({ lastKnown }))).toEqual({ kind: 'last', ...lastKnown });
  });

  it('has nothing to say for an item never seen with a price', () => {
    expect(headline(figures({}))).toEqual({ kind: 'none' });
  });
});

describe('countLabel', () => {
  it.each([
    ['asking', 1, '1 listing'],
    ['asking', 5, '5 listings'],
    ['sold', 1, '1 sale'],
    ['sold', 6, '6 sales'],
  ] as const)('%s %i reads %s', (kind, count, expected) => {
    expect(countLabel(kind, count)).toBe(expected);
  });
});
