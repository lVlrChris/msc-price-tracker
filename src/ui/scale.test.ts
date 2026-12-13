import { describe, expect, it } from 'vitest';
import { mesoTier, niceTicks } from './scale';

describe('mesoTier', () => {
  it.each([
    [899, 'copper'],
    [1_000, 'gold'],
    [99_999, 'gold'],
    [100_000, 'bills'],
    [1_200_000, 'bills'],
    [10_000_000, 'sack'],
    [18_000_000, 'sack'],
  ])('drops %i mesos as %s', (mesos, tier) => {
    expect(mesoTier(mesos)).toBe(tier);
  });
});

describe('niceTicks', () => {
  it('covers the range with round steps', () => {
    expect(niceTicks(1_100_000, 2_000_000)).toEqual([1_000_000, 1_500_000, 2_000_000]);
  });

  it('always reaches past both ends', () => {
    const ticks = niceTicks(4_800, 5_500);
    expect(ticks[0]).toBeLessThanOrEqual(4_800);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(5_500);
  });

  it('still gives a range when every price is the same', () => {
    const ticks = niceTicks(6_499, 6_499);
    expect(ticks.length).toBeGreaterThan(1);
    expect(ticks[0]).toBeLessThan(6_499);
  });
});
