import type { ShopRow } from '../shared/types.js';

// What makes two rows "the same listing". The slot isn't part of it, because
// scrolling moves listings to other slots.
export type Listing = Pick<ShopRow, 'name' | 'bundle' | 'price' | 'rawPrice' | 'soldOut'>;

// The item a scanned name means, or null when it means none for certain.
export type ItemOf = (name: string) => number | null;
const noItem: ItemOf = () => null;

// With `itemOf`, a listing goes by its item, so two readings of one name ("Sabre", "Sahre")
// are one listing. A name with no item goes by its text. The key must come from the name on
// both sides: a tooltip's item isn't used, or a hovered cut-off name would stop matching
// its next reading, which has none yet.
export function listingKey(row: Listing, itemOf: ItemOf = noItem): string {
  // An unreadable price (null) falls back to the raw OCR text.
  const price = row.price ?? `raw:${row.rawPrice}`;
  return JSON.stringify([itemOf(row.name) ?? row.name, row.bundle, price, row.soldOut]);
}

// Where a shop was seen. Null is "not known then", not a place of its own.
export type ShopSpot = { mapId: number | null; channel: number | null };

// A character runs one shop, in one place. Seen somewhere else, it's moved. Only two things
// that are both known can differ: a shop seen with the minimap hidden hasn't moved.
export function shopMoved(before: ShopSpot, now: ShopSpot): boolean {
  const differ = (a: number | null, b: number | null) => a !== null && b !== null && a !== b;
  return differ(before.mapId, now.mapId) || differ(before.channel, now.channel);
}

// The rows of a new capture that this visit hasn't recorded yet. A row is new when
// the capture shows more copies of its listing than the visit has recorded, so two
// identical listings are both kept, but seeing them again after scrolling adds nothing.
export function pickNewRows<T extends Listing>(
  recorded: Listing[],
  rows: T[],
  itemOf: ItemOf = noItem,
): T[] {
  const recordedCount = new Map<string, number>();
  for (const listing of recorded) {
    const key = listingKey(listing, itemOf);
    recordedCount.set(key, (recordedCount.get(key) ?? 0) + 1);
  }

  const seenNow = new Map<string, number>();
  return rows.filter((row) => {
    const key = listingKey(row, itemOf);
    const count = (seenNow.get(key) ?? 0) + 1;
    seenNow.set(key, count);
    return count > (recordedCount.get(key) ?? 0);
  });
}
