import type { ShopListItem } from '../../shared/types';
import type { SellRow } from './sell-list';

// The shop you mean to set up, checked against what you have. Pure, so it's unit-tested.

export const SHOP_SIZE = 18; // a player shop's slots, as electron/prices/inventory-overview.ts enforces

export type ShopLine = ShopListItem & {
  bundles: number;
  earns: number | null; // if every bundle sells; null until it has a price
  // What you have now: none left, too few for this quantity, or some still in storage.
  status: 'gone' | 'short' | 'fetch' | 'ready';
  have: number;
  stored: number;
};

export function shopLines(list: ShopListItem[], rows: SellRow[]): ShopLine[] {
  const byItem = new Map(rows.map((row) => [row.itemId, row]));
  return list.map((entry) => {
    const row = byItem.get(entry.itemId);
    const have = row?.quantity ?? 0;
    const carrying = row?.carrying ?? 0;
    const bundles = Math.floor(entry.quantity / entry.bundle);
    const status =
      have === 0
        ? 'gone'
        : have < entry.quantity
          ? 'short'
          : carrying < entry.quantity
            ? 'fetch'
            : 'ready';
    return {
      ...entry,
      bundles,
      earns: entry.price === null ? null : bundles * entry.price,
      status,
      have,
      stored: row?.stored ?? 0,
    };
  });
}

// What the whole shop brings in if everything sells, from the lines with a price, and how many
// lines still wait for one.
export function shopTotal(lines: ShopLine[]): { earns: number; unpriced: number } {
  let earns = 0;
  let unpriced = 0;
  for (const line of lines) {
    if (line.earns === null) unpriced++;
    else earns += line.earns;
  }
  return { earns, unpriced };
}

// The entry a ticked row starts with: as many whole bundles as you have, at the suggested price.
// Without one (nobody listed it this week) it comes in with no price, for you to set: a made-up
// price would be a guess, and what an NPC pays is never worth listing at. Null with not even
// one bundle.
export function newEntry(row: SellRow): ShopListItem | null {
  const quantity = Math.floor(row.quantity / row.bundle) * row.bundle;
  if (quantity === 0) return null;
  return {
    itemId: row.itemId,
    name: row.name,
    quantity,
    bundle: row.bundle,
    price: row.bundlePrice === null ? null : Math.round(row.bundlePrice),
  };
}

// What an NPC pays for a shop line's bundle, beside its price, and whether the price you set is
// under it: then an NPC pays more than a player would. Null when an NPC pays nothing or the
// price isn't known yet.
export function npcFloor(
  line: Pick<ShopListItem, 'bundle' | 'price'>,
  npcPrice: number | null,
): { price: number; under: boolean } | null {
  if (npcPrice === null || npcPrice <= 0) return null;
  const price = npcPrice * line.bundle;
  return { price, under: line.price !== null && line.price < price };
}

// A quantity you typed, or null when it isn't one the game would take: whole bundles only.
export function parseQuantity(text: string, bundle: number): number | null {
  const value = Number(text.replace(/[,\s]/g, ''));
  if (!Number.isInteger(value) || value < bundle || value > 1_000_000) return null;
  return value % bundle === 0 ? value : null;
}
