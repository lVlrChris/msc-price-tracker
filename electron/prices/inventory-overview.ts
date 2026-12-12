import { asc, eq, sql } from 'drizzle-orm';
import type {
  InventoryOverview,
  NeedsLook,
  OwnedItem,
  ShopListEntry,
  ShopListItem,
  TabRead,
} from '../../shared/types.js';
import { getDb } from '../db/db.js';
import { getPriceContext } from './price-context.js';
import { isRechargeable } from '../catalog/rechargeable.js';
import { inventorySlots, inventoryTabs, items, shopList } from '../db/schema.js';

// What the Inventory screen shows, and the list of what you mean to put in your shop.

export const SHOP_ITEMS_MAX = 18; // a player shop's size

type SlotRow = {
  owner: string;
  tab: string;
  slot: number;
  state: string;
  itemId: number | null;
  name: string | null;
  category: string | null;
  sharedIds: number[];
  quantity: number | null;
  picture: string;
  seenAt: Date;
};

// Slots into items you have, added up per item, and the slots that need a look. Pure: tested
// without a database.
type Owned = Omit<OwnedItem, 'context' | 'soldPrices'>;

export function groupSlots(rows: SlotRow[]): { owned: Owned[]; needsLook: NeedsLook[] } {
  const owned = new Map<number, Owned>();
  const needsLook: NeedsLook[] = [];
  for (const row of rows) {
    if (row.state !== 'item' || row.itemId === null || row.name === null) {
      needsLook.push({
        owner: row.owner,
        tab: row.tab,
        slot: row.slot,
        state: row.state === 'shared' ? 'shared' : 'unknown',
        possible: row.sharedIds.length,
        quantity: row.quantity,
        picture: row.picture,
        seenAt: row.seenAt,
      });
      continue;
    }
    const entry = owned.get(row.itemId) ?? {
      itemId: row.itemId,
      name: row.name,
      carrying: 0,
      stored: 0,
      picture: row.picture,
      category: row.category ?? '',
    };
    // A slot of throwing stars is one stack, sold whole, whatever number it shows: one item.
    const quantity = isRechargeable(row.itemId) ? 1 : (row.quantity ?? 0);
    if (row.owner === 'storage') entry.stored += quantity;
    else entry.carrying += quantity;
    owned.set(row.itemId, entry);
  }
  return { owned: [...owned.values()], needsLook };
}

export async function getInventoryOverview(): Promise<InventoryOverview> {
  const db = getDb();
  const rows = await db
    .select({
      owner: inventorySlots.owner,
      tab: inventorySlots.tab,
      slot: inventorySlots.slot,
      state: inventorySlots.state,
      itemId: inventorySlots.itemId,
      name: items.name,
      category: items.category,
      sharedIds: inventorySlots.sharedIds,
      quantity: inventorySlots.quantity,
      picture: inventorySlots.picture,
      seenAt: inventorySlots.seenAt,
    })
    .from(inventorySlots)
    .leftJoin(items, eq(items.id, inventorySlots.itemId))
    // lower(): the database sorts text by byte (collation C), which puts every capital first.
    .orderBy(
      sql`lower(${inventorySlots.owner})`,
      asc(inventorySlots.owner),
      asc(inventorySlots.tab),
      asc(inventorySlots.slot),
    );

  const { owned, needsLook } = groupSlots(rows);
  const refs = owned.map(({ itemId, name }) => ({ itemId, name }));
  const [contexts, sold] = await Promise.all([
    getPriceContext(refs, null),
    getPriceContext(refs, null, 7, true),
  ]);
  const contextOf = new Map(contexts.map((context) => [context.itemId, context]));
  const soldOf = new Map(sold.map((context) => [context.itemId, context.unitPrices]));

  const tabs: TabRead[] = await db.select().from(inventoryTabs);
  const list: ShopListItem[] = await db
    .select({
      itemId: shopList.itemId,
      name: items.name,
      quantity: shopList.quantity,
      bundle: shopList.bundle,
      price: shopList.price,
    })
    .from(shopList)
    .innerJoin(items, eq(items.id, shopList.itemId))
    .orderBy(asc(shopList.addedAt));

  return {
    items: owned.flatMap((item) => {
      const context = contextOf.get(item.itemId);
      return context ? [{ ...item, context, soldPrices: soldOf.get(item.itemId) ?? [] }] : [];
    }),
    needsLook,
    tabs,
    shopList: list,
  };
}

const isCount = (value: unknown, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max;

export function isShopListEntry(value: unknown): value is ShopListEntry {
  if (typeof value !== 'object' || value === null) return false;
  const { itemId, quantity, bundle, price } = value as Record<string, unknown>;
  return (
    isCount(itemId, 2_000_000_000) &&
    isCount(quantity, 1_000_000) &&
    isCount(bundle, 10_000) &&
    (quantity as number) % (bundle as number) === 0 && // the game sells whole bundles
    (price === null || isCount(price, Number.MAX_SAFE_INTEGER)) // null: not set yet
  );
}

// Adds an item to the shop list, or changes it. A shop only holds so many.
export async function setShopListEntry({
  itemId,
  quantity,
  bundle,
  price,
}: ShopListEntry): Promise<void> {
  const db = getDb();
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(shopList);
  const [known] = await db.select().from(shopList).where(eq(shopList.itemId, itemId));
  if (!known && count >= SHOP_ITEMS_MAX) {
    throw new Error(`A shop holds ${SHOP_ITEMS_MAX} items.`);
  }
  await db
    .insert(shopList)
    .values({ itemId, quantity, bundle, price })
    .onConflictDoUpdate({ target: shopList.itemId, set: { quantity, bundle, price } });
}

export async function removeShopListEntry(itemId: number): Promise<void> {
  await getDb().delete(shopList).where(eq(shopList.itemId, itemId));
}
