import type { CraftPlan, OwnedCount, Recipe } from '../../shared/types';

// What a craft list needs: every ingredient added up across its recipes, against what the last
// inventory and storage reads saw. Pure, so it's tested without React (lesson V5).

export type NeedLine = {
  itemId: number;
  name: string;
  need: number; // in all, for the whole list
  carrying: number;
  stored: number;
  missing: number; // still to get; 0 for an ingredient you craft yourself
  additive: boolean; // only ever the journal's Additive
  makers: Recipe[]; // the recipes that make it; empty: it can't be crafted
  // When you craft it yourself: by which recipe, and how many crafts make up what you lack.
  crafting: { recipe: Recipe; crafts: number } | null;
  depth: number; // 0: a recipe on the list needs it; 1: an ingredient you craft needs it; ...
};

export type CraftNeeds = {
  lines: NeedLine[]; // each item once, a crafted ingredient's own ingredients right after it
  meso: number; // what all the crafts cost, the ones for crafted ingredients included
  loops: number[]; // items left as "get it": crafting them would go round in a circle
};

export function craftNeeds(plan: CraftPlan, recipes: Recipe[], owned: OwnedCount[]): CraftNeeds {
  const recipeOf = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const ownedOf = new Map(owned.map((entry) => [entry.itemId, entry]));
  const makersOf = new Map<number, Recipe[]>();
  for (const recipe of recipes) {
    const id = recipe.result.itemId;
    makersOf.set(id, [...(makersOf.get(id) ?? []), recipe]);
  }

  // Crafted ingredients, each with a recipe that really makes it.
  const crafted = new Map<number, Recipe>();
  for (const { itemId, recipeId } of plan.craftItself) {
    const recipe = recipeOf.get(recipeId);
    if (recipe && recipe.result.itemId === itemId) crafted.set(itemId, recipe);
  }

  // An item's crafted ingredients are worked out after every recipe needing it has added its
  // share, so each item is worked out once, with its whole need. Depth-first, finished last
  // comes first (a topological order). An edge back to an item still being visited is a
  // circle (Arrows for Bows ↔ Arrows for Crossbows). The item it starts from, the one you
  // chose to craft later, isn't crafted after all: the breakdown you chose first stands.
  const loops = new Set<number>();
  const order: number[] = [];
  const state = new Map<number, 'visiting' | 'done'>();
  const visit = (itemId: number) => {
    state.set(itemId, 'visiting');
    for (const part of crafted.get(itemId)!.ingredients) {
      if (part.additive || !crafted.has(part.itemId) || loops.has(part.itemId)) continue;
      const seen = state.get(part.itemId);
      if (seen === 'visiting') loops.add(itemId);
      else if (seen === undefined) visit(part.itemId);
    }
    state.set(itemId, 'done');
    order.push(itemId);
  };
  for (const itemId of crafted.keys()) if (!state.has(itemId)) visit(itemId);
  for (const itemId of loops) crafted.delete(itemId);
  order.reverse();

  type Tally = { name: string; need: number; additive: boolean; from: number | null };
  const tally = new Map<number, Tally>(); // in the order items first come up
  const children = new Map<number, number[]>();
  const add = (part: Recipe['ingredients'][number], times: number, from: number | null) => {
    const known = tally.get(part.itemId);
    if (known) {
      known.need += part.count * times;
      known.additive &&= part.additive;
      return;
    }
    tally.set(part.itemId, {
      name: part.name,
      need: part.count * times,
      additive: part.additive,
      from,
    });
    if (from !== null) children.set(from, [...(children.get(from) ?? []), part.itemId]);
  };

  // The Additive (a catalyst) is optional: it counts only for a recipe on the list you ticked it
  // for, and never for one that crafts an ingredient.
  let meso = 0;
  for (const { recipeId, times, additive } of plan.entries) {
    const recipe = recipeOf.get(recipeId);
    if (!recipe) continue; // gone from the recipe list
    meso += recipe.meso * times;
    for (const part of recipe.ingredients) {
      if (!part.additive || additive) add(part, times, null);
    }
  }

  const have = (itemId: number) => {
    const entry = ownedOf.get(itemId);
    return { carrying: entry?.carrying ?? 0, stored: entry?.stored ?? 0 };
  };
  const crafts = new Map<number, number>();
  for (const itemId of order) {
    const recipe = crafted.get(itemId);
    const line = tally.get(itemId);
    if (!recipe || !line) continue; // nothing on the list needs it
    const { carrying, stored } = have(itemId);
    // What you have goes first; a craft makes result.count (Screw: 10 a craft).
    const times = Math.ceil(Math.max(0, line.need - carrying - stored) / recipe.result.count);
    crafts.set(itemId, times);
    if (times === 0) continue;
    meso += recipe.meso * times;
    for (const part of recipe.ingredients) if (!part.additive) add(part, times, itemId);
  }

  // Each item where it first came up: after the recipe list's own, or right after the
  // crafted ingredient that needs it.
  const lines: NeedLine[] = [];
  const emit = (itemId: number, depth: number) => {
    const line = tally.get(itemId)!;
    const { carrying, stored } = have(itemId);
    const recipe = crafted.get(itemId);
    lines.push({
      itemId,
      name: line.name,
      need: line.need,
      carrying,
      stored,
      missing: recipe ? 0 : Math.max(0, line.need - carrying - stored),
      additive: line.additive,
      makers: makersOf.get(itemId) ?? [],
      crafting: recipe ? { recipe, crafts: crafts.get(itemId) ?? 0 } : null,
      depth,
    });
    for (const child of children.get(itemId) ?? []) emit(child, depth + 1);
  };
  for (const [itemId, line] of tally) if (line.from === null) emit(itemId, 0);

  return { lines, meso, loops: [...loops] };
}
