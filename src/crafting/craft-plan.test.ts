import { describe, expect, it } from 'vitest';
import type { CraftPlan } from '../../shared/types';
import { craftPlan, MAX_TIMES } from './craft-plan';

const empty: CraftPlan = { entries: [], craftItself: [] };
const ryden = 1; // recipe ids
const eagleCrow = 2;

describe('craftPlan', () => {
  it('adds a recipe once, and once more makes it one more time', () => {
    const once = craftPlan(empty, { type: 'add', recipeId: ryden });
    expect(once.entries).toEqual([{ recipeId: ryden, times: 1, additive: false }]);
    const twice = craftPlan(once, { type: 'add', recipeId: ryden });
    expect(twice.entries).toEqual([{ recipeId: ryden, times: 2, additive: false }]);
  });

  it('keeps the order recipes were added in', () => {
    let plan = craftPlan(empty, { type: 'add', recipeId: eagleCrow });
    plan = craftPlan(plan, { type: 'add', recipeId: ryden });
    expect(plan.entries.map((entry) => entry.recipeId)).toEqual([eagleCrow, ryden]);
  });

  it('sets how many times, within 1 and the most the app saves', () => {
    const plan = craftPlan(empty, { type: 'add', recipeId: ryden });
    const times = (n: number) =>
      craftPlan(plan, { type: 'setTimes', recipeId: ryden, times: n }).entries[0].times;
    expect(times(3)).toBe(3);
    expect(times(0)).toBe(1);
    expect(times(2.6)).toBe(3);
    expect(times(1_000_000)).toBe(MAX_TIMES);
    expect(times(Number.NaN)).toBe(1); // unchanged
  });

  it('returns a new plan and leaves the old one as it was', () => {
    // The exercise's bug: edited in place, React wouldn't redraw.
    const plan = craftPlan(empty, { type: 'add', recipeId: ryden });
    const next = craftPlan(plan, { type: 'setTimes', recipeId: ryden, times: 3 });
    expect(next).not.toBe(plan);
    expect(next.entries).not.toBe(plan.entries);
    expect(plan.entries[0].times).toBe(1);
  });

  it('adds a recipe with its additive off, and ticks it on and off', () => {
    const plan = craftPlan(empty, { type: 'add', recipeId: ryden });
    expect(plan.entries[0].additive).toBe(false);
    const on = craftPlan(plan, { type: 'setAdditive', recipeId: ryden, additive: true });
    expect(on.entries[0]).toEqual({ recipeId: ryden, times: 1, additive: true });
    // Adding it again counts one more time and keeps the tick.
    expect(craftPlan(on, { type: 'add', recipeId: ryden }).entries[0].additive).toBe(true);
    const off = craftPlan(on, { type: 'setAdditive', recipeId: ryden, additive: false });
    expect(off.entries[0].additive).toBe(false);
  });

  it('removes a recipe but keeps the ingredients you craft yourself', () => {
    let plan = craftPlan(empty, { type: 'add', recipeId: ryden });
    plan = craftPlan(plan, { type: 'craftItself', itemId: 4010106, recipeId: 30 });
    plan = craftPlan(plan, { type: 'remove', recipeId: ryden });
    expect(plan).toEqual({ entries: [], craftItself: [{ itemId: 4010106, recipeId: 30 }] });
  });

  it('crafts an ingredient by one recipe at a time, and can stop', () => {
    let plan = craftPlan(empty, { type: 'craftItself', itemId: 4003001, recipeId: 10 });
    plan = craftPlan(plan, { type: 'craftItself', itemId: 4003001, recipeId: 11 });
    expect(plan.craftItself).toEqual([{ itemId: 4003001, recipeId: 11 }]);
    plan = craftPlan(plan, { type: 'getIt', itemId: 4003001 });
    expect(plan.craftItself).toEqual([]);
  });
});
