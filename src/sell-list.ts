import type { OwnedItem } from '../shared/types';
import { dataStrength, type DataStrength } from './data-strength';

// What you could sell and for how much. Pure, so it's unit-tested: the Inventory screen only
// draws this. See "The Inventory screen" in docs/inventory-plan.md.

const UNDERCUT = 0.01;
const TIDY_DIGITS = 3;
// Arrows and the like sell in bundles, for a fraction of a meso each.
const WHOLE_MESOS_FROM = 2;
// A listing this far below the next one stands alone. Measured on real data: 2 of 52 items, the
// same 2 anywhere from 0.5 to 0.7, and both plainly odd (200 next to 999, 999 next to 8,888).
// The median doesn't work for this: most items have a cheapest listing far below it.
const ALONE = 0.6;
const MIN_LISTINGS = 3;

// A price just under another, so yours is the shop buyers reach first: 1% under, at least 1 meso,
// and rounded down to 3 significant digits so it isn't 3,961.
export function suggestedPrice(under: number): number {
  if (under < WHOLE_MESOS_FROM) return Math.max(0.01, Math.floor(under * 99) / 100);
  const raw = Math.floor(under - Math.max(1, Math.floor(under * UNDERCUT)));
  const step = 10 ** Math.max(0, String(raw).length - TIDY_DIGITS);
  return Math.floor(raw / step) * step;
}

export type SellRow = OwnedItem & {
  quantity: number; // carrying and in storage together
  cheapest: number | null; // cheapest asking price each this week, null without listings
  suggested: number | null;
  worth: number | null; // what the whole stack brings in at the suggested price
  strength: DataStrength;
  // The cheapest listing stands far below the next one, so it may be a misread or a dumped item.
  // Undercutting it would lose money, so the suggestion goes by the next one.
  oddlyCheap: boolean;
};

function toRow(item: OwnedItem): SellRow {
  const { unitPrices, asking } = item.context;
  const quantity = item.carrying + item.stored;
  const cheapest = unitPrices[0] ?? null;
  const next = unitPrices[1] ?? null;
  const oddlyCheap =
    unitPrices.length >= MIN_LISTINGS && cheapest !== null && cheapest < next! * ALONE;
  const under = oddlyCheap ? next : cheapest;
  const suggested = under === null ? null : suggestedPrice(under);
  const strength = dataStrength(asking);
  return {
    ...item,
    quantity,
    cheapest,
    suggested,
    worth: suggested === null ? null : suggested * quantity,
    strength,
    oddlyCheap,
  };
}

// Best earners first; what has no price yet comes last, by name.
export function sellRows(items: OwnedItem[]): SellRow[] {
  return items.map(toRow).sort((a, b) => {
    if (a.worth === null && b.worth === null) return a.name.localeCompare(b.name);
    if (a.worth === null) return 1;
    if (b.worth === null) return -1;
    return b.worth - a.worth;
  });
}
