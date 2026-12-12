// Throwing stars (207xxxx) and bullets (233xxxx) are "rechargeable": a stack of them is one item,
// bought and sold whole, so "638 for 550,000" is one stack for 550,000, not 638 at 862 each.
// The same rule as electron/catalog/rechargeable.ts.
export const isRechargeable = (itemId: number | null) =>
  itemId !== null && [207, 233].includes(Math.floor(itemId / 10000));

// How many items a listing's price is for: the "100" in "100 for 500,000", or 1 for a single
// item and for a star stack.
export function pricedBundle(bundle: number | null, itemId: number | null): number {
  return isRechargeable(itemId) ? 1 : (bundle ?? 1);
}
