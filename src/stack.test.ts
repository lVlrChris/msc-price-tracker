import { describe, expect, it } from 'vitest';
import { isRechargeable, pricedBundle } from './stack';

describe('pricedBundle', () => {
  it('is the bundle for things sold by the bundle', () => {
    expect(pricedBundle(100, 2000004)).toBe(100); // 100 Elixirs
  });

  it('is 1 for a single item', () => {
    expect(pricedBundle(null, 1002357)).toBe(1);
  });

  // 638 Kumbi Throwing Stars for 550,000: one stack, however many it holds.
  it.each([
    ['throwing stars', 2070003],
    ['bullets', 2330000],
  ])('is 1 for a stack of %s', (_kind, itemId) => {
    expect(pricedBundle(638, itemId)).toBe(1);
  });

  it('goes by the bundle when the item is not known', () => {
    expect(pricedBundle(638, null)).toBe(638);
  });
});

describe('isRechargeable', () => {
  it('knows stars and bullets by their item id', () => {
    expect(isRechargeable(2070000)).toBe(true);
    expect(isRechargeable(2339999)).toBe(true);
    expect(isRechargeable(2060000)).toBe(false); // arrows stack like potions
    expect(isRechargeable(null)).toBe(false);
  });
});
