import { describe, expect, it } from 'vitest';
import type { Recipe } from '../../shared/types';
import { findRecipes } from './recipe-search';

const recipe = (id: number, profession: string, name: string, uses: string[]): Recipe => ({
  id,
  profession,
  tier: 1,
  result: { itemId: id, name, count: 1 },
  meso: 0,
  ingredients: uses.map((use, i) => ({ itemId: 100 + i, name: use, count: 1, additive: false })),
});

const recipes = [
  recipe(1, 'Smithing', 'Gold Ingot', ['Gold Ore']),
  recipe(2, 'Woodcrafting', 'Ryden', ['Processed Wood', 'Gold Ingot']),
  recipe(3, 'Woodcrafting', 'Processed Wood', ['Tree Branch']),
];

const ids = (found: Recipe[]) => found.map((r) => r.id);

describe('findRecipes', () => {
  it('shows every recipe, or one profession', () => {
    expect(ids(findRecipes(recipes, '', null))).toEqual([1, 2, 3]);
    expect(ids(findRecipes(recipes, '  ', 'Woodcrafting'))).toEqual([2, 3]);
  });

  it('puts recipes that make it before recipes that use it', () => {
    expect(ids(findRecipes(recipes, 'gold ingot', null))).toEqual([1, 2]);
    expect(ids(findRecipes(recipes, 'wood', null))).toEqual([3, 2]);
  });

  it('needs every word, in any order', () => {
    expect(ids(findRecipes(recipes, 'ore gold', null))).toEqual([1]);
    expect(ids(findRecipes(recipes, 'gold branch', null))).toEqual([]);
  });

  it('searches within the chosen profession', () => {
    expect(ids(findRecipes(recipes, 'gold', 'Smithing'))).toEqual([1]);
  });
});
