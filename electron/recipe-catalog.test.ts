import { describe, expect, it } from 'vitest';
import { parseRecipeList } from './recipe-catalog.js';

// Ryden as maplestory.io sends it (2026-11-13), trimmed of fields we don't read.
const ryden = {
  professionId: 3,
  professionName: 'Woodcrafting',
  tier: 6,
  index: 0,
  requiredLevel: 6,
  result: { itemId: 1452004, name: 'Ryden', count: 1 },
  exp: 120,
  ingredients: [
    { itemId: 4003001, name: 'Processed Wood', count: 8 },
    { itemId: 4010106, name: 'Gold Ingot', count: 1 },
    { itemId: 4020103, name: 'Emerald', count: 1 },
    { itemId: 4020106, name: 'Topaz', count: 1 },
    { itemId: 4003000, name: 'Screw', count: 18 },
  ],
  catalyst: { itemId: 4130001, name: 'Two-Handed Weapon Crafting Catalyst', count: 1 },
  meso: 6500,
};

const arrows = {
  professionId: 3,
  professionName: 'Woodcrafting',
  tier: 1,
  index: 0,
  result: { itemId: 2060000, name: 'Arrows for Bows', count: 500 },
  ingredients: [
    { itemId: 4003001, name: 'Processed Wood', count: 1 },
    { itemId: 4003002, name: 'Stiff Feather', count: 1 },
  ],
};

describe('parseRecipeList', () => {
  it('reads a recipe, with its catalyst as an additive ingredient', () => {
    expect(parseRecipeList([ryden])).toEqual([
      {
        professionId: 3,
        profession: 'Woodcrafting',
        tier: 6,
        recipeIndex: 0,
        resultItemId: 1452004,
        resultCount: 1,
        meso: 6500,
        ingredients: [
          { itemId: 4003001, count: 8, additive: false },
          { itemId: 4010106, count: 1, additive: false },
          { itemId: 4020103, count: 1, additive: false },
          { itemId: 4020106, count: 1, additive: false },
          { itemId: 4003000, count: 18, additive: false },
          { itemId: 4130001, count: 1, additive: true },
        ],
      },
    ]);
  });

  it('takes a missing meso cost as 0 and keeps how many one craft makes', () => {
    const [recipe] = parseRecipeList([arrows]);
    expect(recipe.meso).toBe(0);
    expect(recipe.resultCount).toBe(500);
    expect(recipe.ingredients.every((part) => !part.additive)).toBe(true);
  });

  it('skips a recipe with an ingredient it cannot read, rather than needing less', () => {
    const broken = { ...ryden, ingredients: [...ryden.ingredients, { itemId: 'x', count: 1 }] };
    expect(parseRecipeList([broken, arrows]).map((recipe) => recipe.resultItemId)).toEqual([
      2060000,
    ]);
  });

  it('skips entries without a result, tier or ingredients', () => {
    const list = [
      { ...ryden, result: null },
      { ...ryden, tier: 0 },
      { ...ryden, ingredients: [], catalyst: undefined },
      { ...ryden, professionName: ' ' },
      null,
    ];
    expect(parseRecipeList(list)).toEqual([]);
  });

  it('skips a recipe that names one item twice', () => {
    const twice = { ...arrows, ingredients: [...arrows.ingredients, arrows.ingredients[0]] };
    expect(parseRecipeList([twice])).toEqual([]);
  });

  it('rejects a response that is not a list', () => {
    expect(() => parseRecipeList({ error: 'not found' })).toThrow('array');
  });
});
