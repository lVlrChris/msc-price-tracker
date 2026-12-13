# Plan: a crafting helper

Written and built 2026-11-13: the Crafting tab (`src/crafting/CraftingView.tsx`).

## The idea

Pick recipes from the game's Crafting Journal, with how many of each, and get one list of what
they need: how many you have, and what you still have to get. The game's journal only shows
`0/8` for one recipe at a time, from your inventory. The app adds storage, several recipes at
once, and the scan watching shops for what's missing.

## Where the recipes come from

maplestory.io has them for Classic World, the same source as the items, icons and NPC prices, so
the item ids match `items.id` with no name matching. Checked 2026-11-13:

- `/api/MCW/1/craft`: the six professions (Smithing 74 recipes, Weaponcrafting 46, Tailoring 60,
  Woodcrafting 49, Leatherworking 90, Arcforge 47), each with its skill, kit and station item.
- `/api/MCW/1/craft/recipes`: all 366 recipes in one request, about 265 KB. Each has its
  profession, tier, `requiredLevel`, `result` (item id and count), `ingredients` (item id and
  count), an optional `catalyst` (the journal's "Additive", on 299 recipes), `meso`, `exp`,
  `processTimeMs` and `cooldownSeconds` (0 on all of them).
- `/api/MCW/1/craft/{professionId}`: one profession with its recipes.
- `/api/MCW/1/craft/item/{id}`: `producedBy`, `usedIn` and `catalystFor` for one item.

Ryden matches the journal in the game exactly: Processed Wood ×8, Gold Ingot, Emerald, Topaz,
Screw ×18, a Two-Handed Weapon Crafting Catalyst, 6,500 mesos. All 114 ingredient items and all
348 result items are in the item list.

- **Several recipes per item:** 12 items, such as Processed Wood (4 recipes) and Screw (2).
- **Craftable ingredients:** 41 of the 114 ingredients have a recipe of their own (Processed
  Wood, Screw, the ingots, the gems).
- meowdb.com has no public API and asks permission for scraping (see [plan.md](plan.md)).

## Decisions

- **Imported once, into two tables:** `recipes` and `recipe_ingredients` (the catalyst as an
  ingredient with a flag), downloaded at start while `recipes` is empty, like the maps
  (`electron/prices/crafting.ts`). It works offline after that. Fetching per recipe on demand would need
  the network each time and make searching all recipes awkward. A recipe's id is ours: the
  profession, tier and place in the tier are unique, and a refresh keeps the id, so the craft list
  still points at it.
- **The needs are worked out in the renderer** (`src/crafting/craft-needs.ts`), not in SQL as first
  planned: breaking ingredients down is recursive, and it's 366 recipes. Main sends the recipes,
  what the last reads counted per item (inventory and storage apart), and the plan.
- **Have** comes from `inventory_slots`: inventory and storage counted separately, with when each
  was last read. Crafting probably takes only what's in your inventory (not checked yet), so
  storage is a hint to go and get it. Unknown and shared-icon slots don't count. Mesos aren't read,
  so a recipe's meso cost is shown, not checked.
- **Live while you scan** (2026-11-13): when a scan saves a changed slot, or a tooltip names one,
  main sends `inventory:changed` to the main window, and the Crafting page loads what you have
  again: half a second after the first change, at most twice a second while you scroll, always
  ending on the last one. Not on every look (about 14 a second), and not for a read that only
  refreshes a tab's time, so the freshness line can lag while nothing changes. The page also loads
  again when the window comes to the front.
- **Breaking down, on request:** the list holds each recipe's direct ingredients. A craftable
  ingredient has "Craft it yourself", which swaps it for its own recipe's ingredients (Gold Ingot →
  ores), for what you lack after what you have, in whole crafts (Screw makes 10 a craft). An item
  with several recipes asks which one. It holds for the whole list, not per recipe. The arrow
  conversions go in a circle (bow ↔ crossbow arrows): the breakdown chosen first stands, and the
  other stays something to get, which the list says.
- **Storage counts as having it:** "To get" is what's in neither; "+30 stored" under Have says
  what to fetch first.
- **The Additive is off by default** (decided 2026-11-13): the journal's catalyst is optional, so
  each recipe on the list has a "Use the additive" box, unticked when added (`craft_list.additive`,
  migration 0023). Ticked, its catalyst counts in what you need. A recipe that crafts an ingredient
  never uses one.
- **Watch missing:** one button adds every missing item to the Watchlist, so the scan marks it in
  shops.
- **The craft list's state** uses `useReducer` (lesson R16, `src/crafting/craft-plan.ts`): adding a
  recipe, changing how many times, removing it, crafting an ingredient yourself or not. It's saved
  (`craft_list`, `craft_itself`): the page sends the whole plan after each change, outside the
  reducer, so the reducer stays pure.

## Built

1. Import: migration 0022, `electron/catalog/recipe-catalog.ts` (parsing, with tests), `electron/prices/crafting.ts`.
2. Lesson R16, then the craft list's reducer, `src/crafting/craft-plan.ts`, with tests.
3. The needs, `src/crafting/craft-needs.ts`, with tests: totals across recipes, breakdowns, have, to get.
4. The Crafting tab: find recipes by name or by an ingredient's name, and by profession; the craft
   list; what you need; Watch missing; the meso cost of all the crafts.

## Open questions

- Does crafting take items from storage? Only the inventory, by the look of the journal.
- Mesos aren't read from the inventory, so the meso cost is shown, not checked. Reading them was
  dropped on 2026-12-12.
