import { describe, expect, it } from 'vitest';
import type { CraftPlan, Recipe } from '../../shared/types';
import { craftNeeds } from './craft-needs';

const part = (itemId: number, name: string, count: number, additive = false) => ({
  itemId,
  name,
  count,
  additive,
});

// The recipes from maplestory.io (2026-11-13), trimmed to what's needed here.
const ryden: Recipe = {
  id: 1,
  profession: 'Woodcrafting',
  tier: 6,
  result: { itemId: 1452004, name: 'Ryden', count: 1 },
  meso: 6500,
  ingredients: [
    part(4003001, 'Processed Wood', 8),
    part(4010106, 'Gold Ingot', 1),
    part(4003000, 'Screw', 18),
    part(4130001, 'Two-Handed Weapon Crafting Catalyst', 1, true),
  ],
};
const goldIngot: Recipe = {
  id: 2,
  profession: 'Smithing',
  tier: 3,
  result: { itemId: 4010106, name: 'Gold Ingot', count: 1 },
  meso: 100,
  ingredients: [part(4010006, 'Gold Ore', 5)],
};
const screw: Recipe = {
  id: 3,
  profession: 'Weaponcrafting',
  tier: 1,
  result: { itemId: 4003000, name: 'Screw', count: 10 },
  meso: 0,
  ingredients: [part(4010100, 'Bronze Ingot', 1), part(4010101, 'Iron Ingot', 1)],
};
const bowArrows: Recipe = {
  id: 4,
  profession: 'Woodcrafting',
  tier: 1,
  result: { itemId: 2060000, name: 'Arrows for Bows', count: 5 },
  meso: 0,
  ingredients: [part(2061000, 'Arrows for Crossbows', 10)],
};
const crossbowArrows: Recipe = {
  id: 5,
  profession: 'Woodcrafting',
  tier: 1,
  result: { itemId: 2061000, name: 'Arrows for Crossbows', count: 5 },
  meso: 0,
  ingredients: [part(2060000, 'Arrows for Bows', 10)],
};
const recipes = [ryden, goldIngot, screw, bowArrows, crossbowArrows];

// Entries leave the Additive off unless they say otherwise, as the craft list does.
type Entry = { recipeId: number; times: number; additive?: boolean };
const plan = (entries: Entry[], craftItself: CraftPlan['craftItself'] = []): CraftPlan => ({
  entries: entries.map((entry) => ({ additive: false, ...entry })),
  craftItself,
});

describe('craftNeeds', () => {
  it("lists a recipe's ingredients times how often you craft it, against what you have", () => {
    const needs = craftNeeds(plan([{ recipeId: 1, times: 2 }]), recipes, [
      { itemId: 4003001, carrying: 10, stored: 0 },
      { itemId: 4003000, carrying: 6, stored: 20 },
    ]);
    const wood = needs.lines.find((line) => line.name === 'Processed Wood')!;
    expect(wood).toMatchObject({ need: 16, carrying: 10, stored: 0, missing: 6, depth: 0 });
    // Storage counts as having it: you can go and fetch it.
    const screws = needs.lines.find((line) => line.name === 'Screw')!;
    expect(screws).toMatchObject({ need: 36, carrying: 6, stored: 20, missing: 10 });
    expect(needs.meso).toBe(13_000);
  });

  it('adds up an ingredient shared by several recipes into one line', () => {
    const needs = craftNeeds(
      plan([
        { recipeId: 1, times: 1 },
        { recipeId: 2, times: 1 },
      ]),
      recipes,
      [],
    );
    expect(needs.lines.filter((line) => line.name === 'Processed Wood')).toHaveLength(1);
    expect(needs.lines.map((line) => line.name)).toContain('Gold Ore');
  });

  it('leaves the additive out until it is ticked', () => {
    const off = craftNeeds(plan([{ recipeId: 1, times: 2 }]), recipes, []);
    expect(off.lines.map((line) => line.name)).not.toContain('Two-Handed Weapon Crafting Catalyst');
    const on = craftNeeds(plan([{ recipeId: 1, times: 2, additive: true }]), recipes, []);
    expect(on.lines.find((line) => line.additive)).toMatchObject({
      name: 'Two-Handed Weapon Crafting Catalyst',
      need: 2,
      missing: 2,
    });
  });

  it('never counts the additive of a recipe that crafts an ingredient', () => {
    const smelt: Recipe = {
      ...goldIngot,
      ingredients: [...goldIngot.ingredients, part(4130000, 'Ingot Catalyst', 1, true)],
    };
    const needs = craftNeeds(
      plan([{ recipeId: 1, times: 1, additive: true }], [{ itemId: 4010106, recipeId: 2 }]),
      [ryden, smelt],
      [],
    );
    expect(needs.lines.map((line) => line.name)).not.toContain('Ingot Catalyst');
  });

  it('says which ingredients can be crafted', () => {
    const { lines } = craftNeeds(plan([{ recipeId: 1, times: 1 }]), recipes, []);
    expect(lines.find((line) => line.name === 'Gold Ingot')!.makers).toEqual([goldIngot]);
    expect(lines.find((line) => line.name === 'Processed Wood')!.makers).toEqual([]);
  });

  it('breaks a crafted ingredient down into its own ingredients, right after it', () => {
    const needs = craftNeeds(
      plan([{ recipeId: 1, times: 2 }], [{ itemId: 4010106, recipeId: 2 }]),
      recipes,
      [],
    );
    const names = needs.lines.map((line) => line.name);
    expect(names.slice(names.indexOf('Gold Ingot'), names.indexOf('Gold Ingot') + 2)).toEqual([
      'Gold Ingot',
      'Gold Ore',
    ]);
    const ingot = needs.lines.find((line) => line.name === 'Gold Ingot')!;
    expect(ingot).toMatchObject({ missing: 0, crafting: { recipe: goldIngot, crafts: 2 } });
    expect(needs.lines.find((line) => line.name === 'Gold Ore')).toMatchObject({
      need: 10,
      missing: 10,
      depth: 1,
    });
    expect(needs.meso).toBe(13_000 + 200);
  });

  it("uses what you have before crafting, and a craft's whole yield", () => {
    // 36 screws, 6 carried: 30 to make, 10 a craft.
    const needs = craftNeeds(
      plan([{ recipeId: 1, times: 2 }], [{ itemId: 4003000, recipeId: 3 }]),
      recipes,
      [{ itemId: 4003000, carrying: 6, stored: 0 }],
    );
    expect(needs.lines.find((line) => line.name === 'Screw')!.crafting?.crafts).toBe(3);
    expect(needs.lines.find((line) => line.name === 'Iron Ingot')!.need).toBe(3);
  });

  it('crafts nothing when you already have enough', () => {
    const needs = craftNeeds(
      plan([{ recipeId: 1, times: 1 }], [{ itemId: 4010106, recipeId: 2 }]),
      recipes,
      [{ itemId: 4010106, carrying: 1, stored: 0 }],
    );
    expect(needs.lines.find((line) => line.name === 'Gold Ingot')!.crafting?.crafts).toBe(0);
    expect(needs.lines.map((line) => line.name)).not.toContain('Gold Ore');
    expect(needs.meso).toBe(6500);
  });

  it('ignores a crafted ingredient whose recipe makes something else', () => {
    const needs = craftNeeds(
      plan([{ recipeId: 1, times: 1 }], [{ itemId: 4010106, recipeId: 3 }]),
      recipes,
      [],
    );
    expect(needs.lines.find((line) => line.name === 'Gold Ingot')).toMatchObject({
      crafting: null,
      missing: 1,
    });
  });

  it('stops at a circle instead of going round, and says where', () => {
    const arrowsList: Recipe = {
      ...ryden,
      id: 9,
      ingredients: [part(2060000, 'Arrows for Bows', 10)],
    };
    const needs = craftNeeds(
      plan(
        [{ recipeId: 9, times: 1 }],
        [
          { itemId: 2060000, recipeId: 4 },
          { itemId: 2061000, recipeId: 5 },
        ],
      ),
      [...recipes, arrowsList],
      [],
    );
    // Bow arrows were chosen first, so they're crafted: 10 needed, 5 a craft, 2 crafts of 10
    // crossbow arrows each. The crossbow arrows would go back to bow arrows: those you get.
    expect(needs.loops).toEqual([2061000]);
    expect(
      needs.lines.map(({ name, crafting, missing }) => [name, crafting?.crafts, missing]),
    ).toEqual([
      ['Arrows for Bows', 2, 0],
      ['Arrows for Crossbows', undefined, 20],
    ]);
  });

  it('skips a recipe that has gone from the list', () => {
    expect(craftNeeds(plan([{ recipeId: 99, times: 1 }]), recipes, [])).toEqual({
      lines: [],
      meso: 0,
      loops: [],
    });
  });
});
