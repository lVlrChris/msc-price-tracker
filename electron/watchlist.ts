import { asc, eq } from 'drizzle-orm';
import type { Watch, WatchChanges, WatchedItem } from '../shared/types.js';
import { getDb } from './db.js';
import { items, watchlist } from './schema.js';

// The largest target price: target_price is a Postgres integer, which stops here.
export const MAX_MESOS = 2_147_483_647;

// Watches an item, or updates the watch if it's already on the list. Returns the stored row.
// Re-watching keeps the original addedAt, and any field not passed in `changes`.
export async function watchItem(itemId: number, changes: WatchChanges = {}): Promise<Watch> {
    const { targetPrice, note } = changes;
    const [row] = await getDb().insert(watchlist).values({
        itemId,
        targetPrice,
        note,
    }).onConflictDoUpdate({
        target: watchlist.itemId,
        // A column as the value sets the field to itself, so it stays as it was.
        set: {
            targetPrice: targetPrice === undefined ? watchlist.targetPrice : targetPrice,
            note: note === undefined ? watchlist.note : note,
        },
    }).returning();
    return row;
}

// Takes an item off the watchlist. Returns false when it wasn't on it.
export async function unwatchItem(itemId: number): Promise<boolean> {
    const removed = await getDb()
        .delete(watchlist)
        .where(eq(watchlist.itemId, itemId))
        .returning({ itemId: watchlist.itemId });
    return removed.length > 0;
}

// Every watched item with its name, alphabetically.
export async function listWatchlist(): Promise<WatchedItem[]> {
    return getDb()
        .select({
            itemId: watchlist.itemId,
            name: items.name,
            category: items.category,
            targetPrice: watchlist.targetPrice,
            note: watchlist.note,
            addedAt: watchlist.addedAt,
        })
        .from(watchlist)
        .innerJoin(items, eq(items.id, watchlist.itemId))
        .orderBy(asc(items.name));
}
