import type { ShopListItem } from '../shared/types';
import type { SellRow } from './sell-list';

// The shop you mean to set up, checked against what you have. Pure, so it's unit-tested.

export const SHOP_SIZE = 18; // a player shop's slots, as electron/inventory-overview.ts enforces

export type ShopLine = ShopListItem & {
  bundles: number;
  earns: number; // if every bundle sells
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
      earns: bundles * entry.price,
      status,
      have,
      stored: row?.stored ?? 0,
    };
  });
}

// The entry a ticked row starts with: as many whole bundles as you have, at the suggested price.
// Null when there's no price yet, or not even one bundle.
export function newEntry(row: SellRow): ShopListItem | null {
  if (row.bundlePrice === null) return null;
  const quantity = Math.floor(row.quantity / row.bundle) * row.bundle;
  if (quantity === 0) return null;
  return {
    itemId: row.itemId,
    name: row.name,
    quantity,
    bundle: row.bundle,
    price: Math.round(row.bundlePrice),
  };
}

// A quantity you typed, or null when it isn't one the game would take: whole bundles only.
export function parseQuantity(text: string, bundle: number): number | null {
  const value = Number(text.replace(/[,\s]/g, ''));
  if (!Number.isInteger(value) || value < bundle || value > 1_000_000) return null;
  return value % bundle === 0 ? value : null;
}
