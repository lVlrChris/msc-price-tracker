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

// The share of listings priced above `unitPrice`, 0 to 1: "cheaper than 70% of listings
// this week". Listings at the same price don't count, so matching the cheapest is 0%.
export function cheaperThan(unitPrice: number, sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  return sorted.filter((price) => price > unitPrice).length / sorted.length;
}

// Compares a price per unit with the median of the item's for-sale listings. Says nothing
// (null) on low data: better no word than a guess.
export function verdict(unitPrice: number, context: PriceContext): Verdict | null {
  if (dataStrength(context.asking) !== 'enough') return null;
  const usual = median(context.unitPrices);
  if (usual === null || usual <= 0) return null;
  const ratio = unitPrice / usual;
  if (ratio <= CHEAP) return 'cheap';
  if (ratio >= PRICEY) return 'pricey';
  return 'typical';
}
