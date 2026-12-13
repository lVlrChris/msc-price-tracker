import type { Recipe } from '../../shared/types';

export const PROFESSIONS = [
  'Smithing',
  'Weaponcrafting',
  'Tailoring',
  'Woodcrafting',
  'Leatherworking',
  'Arcforge',
];

// The recipes the list shows: one profession or all, and those whose item has the search in
// its name, then those that only use it ("gold ore" finds Gold Ingot). In the journal's order
// within each.
export function findRecipes(
  recipes: Recipe[],
  search: string,
  profession: string | null,
): Recipe[] {
  const inProfession =
    profession === null ? recipes : recipes.filter((recipe) => recipe.profession === profession);
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return inProfession;
  const fits = (name: string) => {
    const lower = name.toLowerCase();
    return words.every((word) => lower.includes(word));
  };
  const makes = inProfession.filter((recipe) => fits(recipe.result.name));
  const uses = inProfession.filter(
    (recipe) => !fits(recipe.result.name) && recipe.ingredients.some((part) => fits(part.name)),
  );
  return [...makes, ...uses];
}
