import { useEffect, useState } from 'react';
import type { ItemCount, ItemFigures } from '../../shared/types';
import type { LootPrice, LootPrices } from './loot-worth';

const NOTHING_TO_ASK: LootPrices = new Map();

// What each item picked up is worth, or each one used up cost, by item id: asked for once, when it
// first shows up. Prices change when you scan a shop, and the training view starts anew after that.
// `priceOf` picks the price (loot-worth.ts). Null until the first answer.
export function useLootPrices(
  items: ItemCount[] | null | undefined,
  priceOf: (item: ItemFigures) => LootPrice | null,
  onError: (error: unknown) => void,
): LootPrices | null {
  const [prices, setPrices] = useState<LootPrices | null>(null);
  const ids = (items ?? []).flatMap(({ itemId }) => (itemId === null ? [] : [itemId]));
  const missing = ids.filter((id) => !prices?.has(id));
  const key = missing.join();

  useEffect(() => {
    if (key === '') return;
    let current = true;
    window.shellApi
      .getLootFigures(key.split(',').map(Number))
      .then((figures) => {
        if (!current) return;
        setPrices((known) => {
          const next = new Map(known);
          for (const item of figures) next.set(item.itemId, priceOf(item));
          return next;
        });
      })
      .catch((error) => {
        if (current) onError(error);
      });
    return () => {
      current = false;
    };
    // Not for a new onError: that's a new function on every render. priceOf never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return ids.length === 0 ? NOTHING_TO_ASK : prices;
}
