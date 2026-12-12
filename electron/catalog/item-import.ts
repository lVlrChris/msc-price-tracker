import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { getDb } from '../db/db.js';
import { ITEM_LIST_URL, itemDetailsUrl, parseItemList, parseNpcPrice } from './item-catalog.js';
import { forgetCatalog } from './item-matching.js';
import { mapleFetch, SlowDown } from './maplestory-api.js';
import { items } from '../db/schema.js';

// Rows per INSERT. Postgres allows 65,535 values per query; 1,000 rows × 4 columns stays far below.
const BATCH_SIZE = 1000;

// Downloads the whole item list (one ~2.6 MB request) and saves every item.
// Running it again is safe: an item that already exists gets its fields refreshed.
export async function importItems(): Promise<number> {
  const response = await mapleFetch(ITEM_LIST_URL, {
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

// NPC prices come one item at a time, from each item's details: 2,655 requests, about 9 minutes
// at the pace mapleFetch allows (maplestory-api.ts). So they're fetched in the background, and
// only for items that don't have one yet: after the first run, a start asks for nothing (only
// for items the list newly added). Two at a time, so the icons get their share of the pace.
const DETAIL_DOWNLOADS = 2;
// This many failures in a row means maplestory.io (or the network) is down: stop, try next start.
const GIVE_UP_AFTER = 20;

async function fetchNpcPrice(id: number): Promise<number | null> {
  const response = await mapleFetch(itemDetailsUrl(id), {
    signal: AbortSignal.timeout(15_000),
  });
  // No details at all (skins, mostly): nothing to sell, so an NPC pays nothing.
  if (response.status === 404) return 0;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return parseNpcPrice(await response.json());
}

// Fetches and saves the NPC price of every item that has none yet. Cash items are left out: an
// NPC doesn't buy them. Returns how many were saved.
export async function fetchMissingNpcPrices(): Promise<number> {
  const db = getDb();
  const missing = await db
    .select({ id: items.id })
    .from(items)
    .where(and(isNull(items.npcPrice), eq(items.isCash, false)))
    .orderBy(items.id);
  const queue = missing.map((row) => row.id);
  let saved = 0;
  let failuresInARow = 0;
  await Promise.all(
    Array.from({ length: DETAIL_DOWNLOADS }, async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        try {
          const price = await fetchNpcPrice(id);
          failuresInARow = 0;
          if (price === null) continue;
          await db.update(items).set({ npcPrice: price }).where(eq(items.id, id));
          saved++;
        } catch (error) {
          // The site said to slow down: stop at once rather than knock again.
          if (!(error instanceof SlowDown) && ++failuresInARow < GIVE_UP_AFTER) continue;
          queue.length = 0; // the other downloads stop too
          throw new Error(`Fetching NPC prices stopped after ${saved}`, { cause: error });
        }
      }
    }),
  );
  return saved;
}
