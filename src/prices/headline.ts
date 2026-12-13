import type { DataCounts, PriceFigures } from '../../shared/types';
import { dataStrength, type DataStrength } from './data-strength';
import { roundMesos } from '../ui/format';

// The figure an item leads with, in the Prices list and on its card (docs/low-data-plan.md):
// - sold: the median sold price, once there are enough sales to go by
// - asking: otherwise the cheapest asking price. Unsold listings tend to be overpriced
//   (that's why they're still there), so the cheapest is the honest "you could buy it for".
// - sold, again: sales but nothing for sale; recent sales say more than an old asking price
// - last: nothing in the window; the last known price, with its date
// - none: never seen with a price
export type Headline =
  | { kind: 'sold' | 'asking'; price: number; counts: DataCounts; strength: DataStrength }
  | { kind: 'last'; price: number; at: Date; sold: boolean }
  | { kind: 'none' };

export function headline(figures: PriceFigures): Headline {
  const { asking, sales, lastKnown } = figures;
  // Prices each can be fractions (stacks, medians); round them once, here, for showing.
  const medianSold = figures.medianSold === null ? null : roundMesos(figures.medianSold);
  const lowestAsking = figures.lowestAsking === null ? null : roundMesos(figures.lowestAsking);
  const salesStrength = dataStrength(sales);
  if (salesStrength === 'enough' && medianSold !== null) {
    return { kind: 'sold', price: medianSold, counts: sales, strength: salesStrength };
  }
  if (asking.count > 0 && lowestAsking !== null) {
    return { kind: 'asking', price: lowestAsking, counts: asking, strength: dataStrength(asking) };
  }
  if (sales.count > 0 && medianSold !== null) {
    return { kind: 'sold', price: medianSold, counts: sales, strength: salesStrength };
  }
  if (lastKnown) return { kind: 'last', ...lastKnown, price: roundMesos(lastKnown.price) };
  return { kind: 'none' };
}

// "1 seller", "3 sellers".
export function sellerLabel(sellers: number): string {
  return `${sellers} ${sellers === 1 ? 'seller' : 'sellers'}`;
}

// "1 listing", "5 listings", "1 sale", "6 sales": what the figure rests on.
export function countLabel(kind: 'sold' | 'asking', count: number): string {
  const noun = kind === 'sold' ? 'sale' : 'listing';
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}
