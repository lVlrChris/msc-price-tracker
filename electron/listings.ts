import type { ShopRow } from '../shared/types.js';

// What makes two rows "the same listing". The slot isn't part of it, because
// scrolling moves listings to other slots.
export type Listing = Pick<ShopRow, 'name' | 'bundle' | 'price' | 'rawPrice' | 'soldOut'>;

export function listingKey(row: Listing): string {
  // An unreadable price (null) falls back to the raw OCR text.
  const price = row.price ?? `raw:${row.rawPrice}`;
  return JSON.stringify([row.name, row.bundle, price, row.soldOut]);
}

// The rows of a new capture that this visit hasn't recorded yet. A row is new when
// the capture shows more copies of its listing than the visit has recorded, so two
// identical listings are both kept, but seeing them again after scrolling adds nothing.
export function pickNewRows<T extends Listing>(recorded: Listing[], rows: T[]): T[] {
  const recordedCount = new Map<string, number>();
  for (const listing of recorded) {
    const key = listingKey(listing);
    recordedCount.set(key, (recordedCount.get(key) ?? 0) + 1);
  }

  const seenNow = new Map<string, number>();
  return rows.filter((row) => {
    const key = listingKey(row);
    const count = (seenNow.get(key) ?? 0) + 1;
    seenNow.set(key, count);
    return count > (recordedCount.get(key) ?? 0);
  });
}
