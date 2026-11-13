import { describe, expect, it } from 'vitest';
import { isCraftPlan } from './crafting.js';

describe('isCraftPlan', () => {
  const entry = { recipeId: 213, times: 2, additive: false };

  it('takes recipes with how many times and whether to use the additive', () => {
    expect(
      isCraftPlan({ entries: [entry], craftItself: [{ itemId: 4010106, recipeId: 10 }] }),
    ).toBe(true);
  });

  it('refuses an entry without the additive flag, or a recipe listed twice', () => {
    expect(isCraftPlan({ entries: [{ recipeId: 213, times: 2 }], craftItself: [] })).toBe(false);
    expect(isCraftPlan({ entries: [entry, entry], craftItself: [] })).toBe(false);
  });

  it('refuses times outside 1 to 9,999', () => {
    expect(isCraftPlan({ entries: [{ ...entry, times: 0 }], craftItself: [] })).toBe(false);
    expect(isCraftPlan({ entries: [{ ...entry, times: 10_000 }], craftItself: [] })).toBe(false);
  });
});
