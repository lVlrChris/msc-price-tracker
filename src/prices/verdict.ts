import type { PriceContext } from '../../shared/types';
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

// What an item typically goes for: the median of its prices. They come without the ones far off
// the rest (placeholders, misreads, troll prices), which the main process leaves out by the one
// rule every price uses (electron/prices/outliers.ts).
export function typicalPrice(sorted: number[]): number | null {
  return median(sorted);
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
