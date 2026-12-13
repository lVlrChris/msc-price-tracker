import type { DataCounts } from '../../shared/types';

// How far to trust a price figure, from how much it rests on (docs/low-data-plan.md):
// - enough: enough sellers and listings to go by
// - low: something in the window, but not enough to trust
// - stale: nothing in the window, but seen before
// - none: never seen
export type DataStrength = 'enough' | 'low' | 'stale' | 'none';

// A first guess, to tune on real data. Sellers count separately because one seller
// with ten identical rows is one opinion, not ten.
export const ENOUGH_SELLERS = 3;
export const ENOUGH_COUNT = 5;

// The one rule every screen uses for "low data". Pass the counts of the figure you show:
// for-sale listings for an asking price, sales for "Sold for".
export function dataStrength(counts: DataCounts): DataStrength {
  if (counts.count === 0) return counts.lastSeen === null ? 'none' : 'stale';
  if (counts.count >= ENOUGH_COUNT && counts.sellers >= ENOUGH_SELLERS) return 'enough';
  return 'low';
}
