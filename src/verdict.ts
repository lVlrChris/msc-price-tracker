import type { PriceContext } from '../shared/types';
import { dataStrength } from './data-strength';

// How a price compares with what the same item usually goes for (docs/price-verdict-plan.md).
export type Verdict = 'cheap' | 'typical' | 'pricey';

// A first guess, to tune after looking at real scans: at most 80% of the usual price is
// cheap, at least 125% is pricey.
export const CHEAP = 0.8;
export const PRICEY = 1.25;

// The middle value of a sorted list (the average of the two middle ones for an even
// count). Unlike the average, one silly listing at 999,999,999 doesn't move it.
export function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// A price more than this many times the usual is a placeholder, not an offer. Sellers ask
// 8,888,888,888 for a row they never want sold: their shop can't sell out, so it keeps its
// spot. Placeholders still show and count as listings, but leave typical prices alone.
// The same rule as PLACEHOLDER in electron/lookup.ts.
export const PLACEHOLDER = 100;

// `sorted` without placeholders. The usual price to compare with is the lower of the two
// middle values: with [2,999, 8,888,888,888] the median is half the placeholder, but the
// lower middle is 2,999. A price that's alone is its own usual, so it always counts.
export function withoutPlaceholders(sorted: number[]): number[] {
  if (sorted.length === 0) return sorted;
  const usual = sorted[Math.ceil(sorted.length / 2) - 1];
  return sorted.filter((price) => price <= usual * PLACEHOLDER);
}

// What an item typically goes for: the median of its prices, placeholders left out.
export function typicalPrice(sorted: number[]): number | null {
  return median(withoutPlaceholders(sorted));
}

// Compares a price per unit with the typical price of the item's for-sale listings. Says nothing
// (null) on low data: better no word than a guess.
export function verdict(unitPrice: number, context: PriceContext): Verdict | null {
  if (dataStrength(context.asking) !== 'enough') return null;
  const usual = typicalPrice(context.unitPrices);
  if (usual === null || usual <= 0) return null;
  const ratio = unitPrice / usual;
  if (ratio <= CHEAP) return 'cheap';
  if (ratio >= PRICEY) return 'pricey';
  return 'typical';
}

// Listed for less than an NPC shop pays for it: buy it, sell it to an NPC, keep the difference.
// Unlike the verdict this needs no other listings, since the NPC price is fixed. An NPC price of
// 0 (or none) never counts.
export function belowNpcPrice(unitPrice: number, context: PriceContext | null): boolean {
  const npc = context?.npcPrice ?? null;
  return npc !== null && npc > 0 && unitPrice < npc;
}
