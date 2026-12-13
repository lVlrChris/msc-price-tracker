// Throwing stars (207xxxx) and bullets (233xxxx) are "rechargeable": a stack of them is one item,
// bought and sold whole, so "638 for 550,000" is one stack for 550,000, not 638 at 862 each.
// What an NPC pays (items.npc_price) is for the stack too. The game's own rule, by item id.
// The same rule as isRechargeable in src/scan/stack.ts; the SQL in item-group.ts and prices.ts uses
// RECHARGEABLE_TYPES.
export const RECHARGEABLE_TYPES = [207, 233];

export const isRechargeable = (itemId: number | null) =>
  itemId !== null && RECHARGEABLE_TYPES.includes(Math.floor(itemId / 10000));
