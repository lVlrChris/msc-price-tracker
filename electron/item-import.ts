import { count, sql } from 'drizzle-orm';
import { getDb } from './db.js';
import { ITEM_LIST_URL, parseItemList } from './item-catalog.js';
import { forgetCatalog } from './item-matching.js';
import { items } from './schema.js';

// Rows per INSERT. Postgres allows 65,535 values per query; 1,000 rows × 4 columns stays far below.
const BATCH_SIZE = 1000;

// Downloads the whole item list (one ~2.6 MB request) and saves every item.
// Running it again is safe: an item that already exists gets its fields refreshed.
export async function importItems(): Promise<number> {
  const response = await fetch(ITEM_LIST_URL, {
    headers: { 'User-Agent': 'ms-price-tracker (personal price tracker)' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`Item list download failed: HTTP ${response.status}`);

  const rows = parseItemList(await response.json());
  if (rows.length === 0) throw new Error('The item list download contained no usable items');

  // One transaction: either the whole list is saved, or none of it.
  await getDb().transaction(async (tx) => {
    for (let start = 0; start < rows.length; start += BATCH_SIZE) {
      await tx
        .insert(items)
        .values(rows.slice(start, start + BATCH_SIZE))
        .onConflictDoUpdate({
          target: items.id,
          // `excluded` is Postgres's name for the row this INSERT tried to add.
          set: {
            name: sql`excluded.name`,
            category: sql`excluded.category`,
            isCash: sql`excluded.is_cash`,
          },
        });
    }
  });
  forgetCatalog();
  return rows.length;
}

// The list rarely changes, so it's only downloaded while the table is still empty.
// Returns how many items were imported, or null when nothing needed doing.
export async function importItemsIfEmpty(): Promise<number | null> {
  const [{ total }] = await getDb().select({ total: count() }).from(items);
  if (total > 0) return null;
  return importItems();
}
