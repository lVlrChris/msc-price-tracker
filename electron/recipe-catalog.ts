// maplestory.io's crafting recipes for MapleStory Classic World: all six professions of the
// game's Crafting Journal in one list (366 recipes, about 265 KB). See docs/crafting-plan.md.
export const RECIPE_LIST_URL = 'https://maplestory.io/api/MCW/1/craft/recipes';

export type ParsedIngredient = { itemId: number; count: number; additive: boolean };

export type ParsedRecipe = {
  professionId: number;
  profession: string;
  tier: number;
  recipeIndex: number;
  resultItemId: number;
  resultCount: number;
  meso: number;
  ingredients: ParsedIngredient[];
};

// Like the item and map lists: every entry is checked, and one that doesn't fit is skipped.
export function parseRecipeList(json: unknown): ParsedRecipe[] {
  if (!Array.isArray(json)) throw new Error('Expected the recipe list to be an array');
  return json.map(toRecipe).filter((recipe) => recipe !== null);
}

const isWhole = (value: unknown, min: number): value is number =>
  Number.isInteger(value) && (value as number) >= min;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;

// { itemId, name, count }: the name isn't kept, the items table has it.
function toIngredient(value: unknown, additive: boolean): ParsedIngredient | null {
  const entry = asRecord(value);
  if (!entry || !isWhole(entry.itemId, 1) || !isWhole(entry.count, 1)) return null;
  return { itemId: entry.itemId, count: entry.count, additive };
}

function toRecipe(value: unknown): ParsedRecipe | null {
  const entry = asRecord(value);
  if (!entry) return null;
  const { professionId, professionName, tier, index, result, ingredients, catalyst, meso } = entry;
  if (
    !isWhole(professionId, 0) ||
    typeof professionName !== 'string' ||
    professionName.trim() === '' ||
    !isWhole(tier, 1) ||
    !isWhole(index, 0) ||
    !Array.isArray(ingredients)
  ) {
    return null;
  }
  const made = toIngredient(result, false);
  if (!made) return null;
  // 18 recipes (the arrows) come without a meso cost: the journal shows none for them either.
  if (meso !== undefined && !isWhole(meso, 0)) return null;

  const parts = ingredients.map((ingredient) => toIngredient(ingredient, false));
  if (catalyst !== undefined && catalyst !== null) parts.push(toIngredient(catalyst, true));
  // A recipe with one unreadable ingredient would claim to need less than it does: skip it whole.
  if (parts.length === 0 || parts.some((part) => part === null)) return null;
  const checked = parts as ParsedIngredient[];
  // One row per item in the database; the data has no recipe that names an item twice.
  if (new Set(checked.map((part) => part.itemId)).size !== checked.length) return null;

  return {
    professionId,
    profession: professionName.trim(),
    tier,
    recipeIndex: index,
    resultItemId: made.itemId,
    resultCount: made.count,
    meso: meso ?? 0,
    ingredients: checked,
  };
}
