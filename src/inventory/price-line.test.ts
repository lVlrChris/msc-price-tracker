import { describe, expect, it } from 'vitest';
import { priceLine } from './price-line';

describe('priceLine', () => {
  it('has nothing to draw without listings', () => {
    expect(priceLine([], 100)).toBeNull();
  });

  it('puts your price left of the cheapest when you undercut it', () => {
    const line = priceLine([3000, 3200, 3900, 4400], 2970)!;
    expect(line.yours).toBeGreaterThan(0);
    expect(line.yours).toBeLessThan(line.dots[0].at);
    expect(line.dots.at(-1)!.at).toBeLessThan(100);
    expect(line.dearer).toBe(0);
  });

  it('stacks equal prices, up to four dots', () => {
    const line = priceLine([100, 100, 100, 100, 100, 100, 150], null)!;
    expect(line.dots.map((dot) => dot.level)).toEqual([0, 1, 2, 3, 0]);
    expect(new Set(line.dots.slice(0, 4).map((dot) => dot.at)).size).toBe(1);
    expect(line.yours).toBeNull();
  });

  it('ends at twice the typical price and counts the dearer ones', () => {
    const line = priceLine([100, 110, 120, 130, 900], 99)!;
    expect(line.dots).toHaveLength(4);
    expect(line.dearer).toBe(1);
  });

  it('keeps your own price on the line, however dear', () => {
    const line = priceLine([100, 110, 120], 1000)!;
    expect(line.yours).toBeGreaterThan(90);
    expect(line.yours).toBeLessThan(100);
  });

  it('puts one listing in the middle, not at an end', () => {
    expect(priceLine([5000], null)!.dots).toEqual([{ at: 50, level: 0 }]);
  });
});
