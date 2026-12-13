import { and, asc, count, eq, isNotNull, sql } from 'drizzle-orm';
import type {
  CraftingOverview,
  CraftPlan,
  OwnedCount,
  Recipe,
  RecipePart,
  TabRead,
} from '../../shared/types.js';
import { getDb } from '../db/db.js';
import { mapleFetch } from '../catalog/maplestory-api.js';
import { RECIPE_LIST_URL, parseRecipeList } from '../catalog/recipe-catalog.js';
import { isRechargeable } from '../catalog/rechargeable.js';
import {
  craftItself,
  craftList,
  inventorySlots,
  inventoryTabs,
  items,
  recipeIngredients,
  recipes,
  watchlist,
} from '../db/schema.js';

// The crafting helper's side in main: the recipes, what you have, and your craft list.
// Working out what the list needs happens in the renderer (src/crafting/craft-needs.ts), where the
// list changes: it's a few hundred recipes, and breaking an ingredient down is recursive,
// which reads better in TypeScript than in SQL.

// Downloads every recipe and saves it, with its ingredients. Running it again is safe: a
// recipe that already exists keeps its id, so a craft list pointing at it still does.
export async function importRecipes(): Promise<number> {
  const response = await mapleFetch(RECIPE_LIST_URL, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Recipe list download failed: HTTP ${response.status}`);
  const parsed = parseRecipeList(await response.json());

  const db = getDb();
  // A recipe for an item the item list doesn't have can't be shown or joined: leave it out.
  const known = new Set((await db.select({ id: items.id }).from(items)).map((row) => row.id));
  const usable = parsed.filter(
    (recipe) =>
      known.has(recipe.resultItemId) && recipe.ingredients.every((part) => known.has(part.itemId)),
  );
  if (usable.length === 0) throw new Error('The recipe list download contained no usable recipes');

  await db.transaction(async (tx) => {
    for (const { ingredients, ...recipe } of usable) {
      const [{ id }] = await tx
        .insert(recipes)
        .values(recipe)
        .onConflictDoUpdate({
          target: [recipes.professionId, recipes.tier, recipes.recipeIndex],
          set: {
            profession: sql`excluded.profession`,
            resultItemId: sql`excluded.result_item_id`,
            resultCount: sql`excluded.result_count`,
            meso: sql`excluded.meso`,
          },
        })
        .returning({ id: recipes.id });
      await tx.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, id));
      await tx
        .insert(recipeIngredients)
        .values(ingredients.map((part) => ({ ...part, recipeId: id })));
    }
  });
  return usable.length;
}

// Like the maps: downloaded only while the table is empty. Needs the items first.
export async function importRecipesIfEmpty(): Promise<number | null> {
  const [{ total }] = await getDb().select({ total: count() }).from(recipes);
  if (total > 0) return null;
  return importRecipes();
}

async function listRecipes(): Promise<Recipe[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: recipes.id,
      profession: recipes.profession,
      tier: recipes.tier,
      itemId: recipes.resultItemId,
      name: items.name,
      count: recipes.resultCount,
      meso: recipes.meso,
    })
    .from(recipes)
    .innerJoin(items, eq(items.id, recipes.resultItemId))
    .orderBy(asc(recipes.professionId), asc(recipes.tier), asc(recipes.recipeIndex));
  const parts = await db
    .select({
      recipeId: recipeIngredients.recipeId,
      itemId: recipeIngredients.itemId,
      name: items.name,
      count: recipeIngredients.count,
      additive: recipeIngredients.additive,
    })
    .from(recipeIngredients)
    .innerJoin(items, eq(items.id, recipeIngredients.itemId))
    // The additive last, as in the journal; otherwise the order maplestory.io gave.
    .orderBy(asc(recipeIngredients.additive));
  const partsOf = new Map<number, RecipePart[]>();
  for (const { recipeId, ...part } of parts) {
    partsOf.set(recipeId, [...(partsOf.get(recipeId) ?? []), part]);
  }
  return rows.map(({ id, profession, tier, itemId, name, count, meso }) => ({
    id,
    profession,
    tier,
    result: { itemId, name, count },
    meso,
    ingredients: partsOf.get(id) ?? [],
  }));
}

// Slots with a known item, added up per item: in your inventory, and in storage. A stack of
// throwing stars is one item, as on the Inventory screen (inventory-overview.ts).
export function countOwned(
  rows: { owner: string; itemId: number; quantity: number | null }[],
): OwnedCount[] {
  const owned = new Map<number, OwnedCount>();
  for (const { owner, itemId, quantity } of rows) {
    const entry = owned.get(itemId) ?? { itemId, carrying: 0, stored: 0 };
    const amount = isRechargeable(itemId) ? 1 : (quantity ?? 0);
    if (owner === 'storage') entry.stored += amount;
    else entry.carrying += amount;
    owned.set(itemId, entry);
  }
  return [...owned.values()];
}

export async function getCraftingOverview(): Promise<CraftingOverview> {
  const db = getDb();
  const [recipeList, slots, tabs, entries, itself, watched] = await Promise.all([
    listRecipes(),
    db
      .select({
        owner: inventorySlots.owner,
        itemId: sql<number>`${inventorySlots.itemId}`,
        quantity: inventorySlots.quantity,
      })
      .from(inventorySlots)
      .where(and(eq(inventorySlots.state, 'item'), isNotNull(inventorySlots.itemId))),
    db.select().from(inventoryTabs) as Promise<TabRead[]>,
    db
      .select({
        recipeId: craftList.recipeId,
        times: craftList.times,
        additive: craftList.additive,
      })
      .from(craftList)
      .orderBy(asc(craftList.position)),
    db.select().from(craftItself),
    db.select({ itemId: watchlist.itemId }).from(watchlist),
  ]);
  return {
    recipes: recipeList,
    plan: { entries, craftItself: itself },
    owned: countOwned(slots),
    tabs,
    watched: watched.map((row) => row.itemId),
  };
}

const isId = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 2_000_000_000;

export const MAX_TIMES = 9_999;

// What arrives over IPC: a list of recipes with how many times, each recipe once, and at most
// one recipe per crafted ingredient.
export function isCraftPlan(value: unknown): value is CraftPlan {
  if (typeof value !== 'object' || value === null) return false;
  const { entries, craftItself: itself } = value as Record<string, unknown>;
  if (!Array.isArray(entries) || !Array.isArray(itself)) return false;
  if (entries.length > 500 || itself.length > 500) return false;
  const entriesOk = entries.every((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return false;
    const { recipeId, times, additive } = entry as Record<string, unknown>;
    return (
      isId(recipeId) &&
      typeof additive === 'boolean' &&
      Number.isInteger(times) &&
      (times as number) >= 1 &&
      (times as number) <= MAX_TIMES
    );
  });
  const itselfOk = itself.every((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return false;
    const { itemId, recipeId } = entry as Record<string, unknown>;
    return isId(itemId) && isId(recipeId);
  });
  if (!entriesOk || !itselfOk) return false;
  const plan = value as CraftPlan;
  return (
    new Set(plan.entries.map((entry) => entry.recipeId)).size === plan.entries.length &&
    new Set(plan.craftItself.map((entry) => entry.itemId)).size === plan.craftItself.length
  );
}

// The renderer keeps the plan and sends all of it after each change: it's small, and saving
// all of it can't leave the table half a step behind.
export async function saveCraftPlan(plan: CraftPlan): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.delete(craftList);
    await tx.delete(craftItself);
    if (plan.entries.length > 0) {
      await tx
        .insert(craftList)
        .values(plan.entries.map((entry, position) => ({ ...entry, position })));
    }
    if (plan.craftItself.length > 0) await tx.insert(craftItself).values(plan.craftItself);
  });
}
