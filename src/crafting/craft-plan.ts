import type { CraftPlan } from '../../shared/types';

// The craft list's reducer (lesson R16, docs/learning/r16-use-reducer.md). Every way the list
// changes is here, and nothing else: no saving, no IPC. The Crafting screen saves the plan after
// each change. Each case returns new arrays and leaves the old plan as it was, so React sees
// the change.

export const MAX_TIMES = 9_999; // as electron/prices/crafting.ts accepts

export type CraftAction =
  | { type: 'add'; recipeId: number } // again: one more time
  | { type: 'setTimes'; recipeId: number; times: number }
  | { type: 'setAdditive'; recipeId: number; additive: boolean }
  | { type: 'remove'; recipeId: number }
  | { type: 'craftItself'; itemId: number; recipeId: number } // also picks another recipe
  | { type: 'getIt'; itemId: number } // stop crafting it: get it instead
  | { type: 'replace'; plan: CraftPlan }; // another device's plan arrived

// A whole number of times from 1 to MAX_TIMES. The times box shows what this makes of what you
// typed, so it never shows a number the list doesn't hold.
export const clampTimes = (times: number) => Math.min(MAX_TIMES, Math.max(1, Math.round(times)));

export function craftPlan(plan: CraftPlan, action: CraftAction): CraftPlan {
  switch (action.type) {
    case 'add': {
      const known = plan.entries.some((entry) => entry.recipeId === action.recipeId);
      if (!known) {
        // The Additive starts off: it's optional, and the catalyst is something extra to get.
        const entry = { recipeId: action.recipeId, times: 1, additive: false };
        return { ...plan, entries: [...plan.entries, entry] };
      }
      return {
        ...plan,
        entries: plan.entries.map((entry) =>
          entry.recipeId === action.recipeId
            ? { ...entry, times: clampTimes(entry.times + 1) }
            : entry,
        ),
      };
    }
    case 'setTimes':
      // Not a number (an emptied box) changes nothing; the box shows the old value again.
      if (!Number.isFinite(action.times)) return plan;
      return {
        ...plan,
        entries: plan.entries.map((entry) =>
          entry.recipeId === action.recipeId
            ? { ...entry, times: clampTimes(action.times) }
            : entry,
        ),
      };
    case 'setAdditive':
      return {
        ...plan,
        entries: plan.entries.map((entry) =>
          entry.recipeId === action.recipeId ? { ...entry, additive: action.additive } : entry,
        ),
      };
    case 'remove':
      // Crafted ingredients stay: "I make my own Gold Ingots" holds for the next recipe too.
      return {
        ...plan,
        entries: plan.entries.filter((entry) => entry.recipeId !== action.recipeId),
      };
    case 'craftItself':
      return {
        ...plan,
        craftItself: [
          ...plan.craftItself.filter((entry) => entry.itemId !== action.itemId),
          { itemId: action.itemId, recipeId: action.recipeId },
        ],
      };
    case 'getIt':
      return {
        ...plan,
        craftItself: plan.craftItself.filter((entry) => entry.itemId !== action.itemId),
      };
    case 'replace':
      return action.plan;
  }
}
