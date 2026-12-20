import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { getDb, inTransaction } from '../db/db.js';
import type { ItemRef, NamedItem, ResolvedName, ShopRow } from '../../shared/types.js';
import type { ItemOf, Listing } from '../scan/listings.js';
import {
  buildCatalog,
  candidatesFor,
  matchName,
  namedItems,
  type Catalog,
  type CatalogItem,
  type NameMatch,
} from './name-matching.js';
import { withoutEnhancement } from '../reading/parsing.js';
import { hasIcon } from '../reading/icon-presence.js';
import { identifyRow, listingItem, type ListingItem } from './row-identity.js';
import { items, priceRecords, shopSnapshots } from '../db/schema.js';
import { withoutSync } from '../sync/tracking.js';

// The item list, loaded once: 7,000+ names are matched against on every save.
let catalog: Catalog | null = null;
// What each scanned name matched, null for nothing: every saved frame asks about every row,
// and a fuzzy search compares a name with the whole list.
const nameMatches = new Map<string, NameMatch | null>();
// The items each name that matched nothing could be: the Prices view asks on every search.
const nameCandidates = new Map<string, CatalogItem[]>();

async function getCatalog(): Promise<Catalog | null> {
  if (!catalog) {
    const rows = await getDb()
      .select({ id: items.id, name: items.name, isCash: items.isCash })
      .from(items);
    if (rows.length === 0) return null; // not imported yet
    catalog = buildCatalog(rows);
  }
  return catalog;
}

// Call after the items table changes, so matching uses the new list.
export function forgetCatalog(): void {
  catalog = null;
  nameMatches.clear();
  nameCandidates.clear();
}

function matchOnce(name: string, truncated: boolean, current: Catalog): NameMatch | null {
  let match = nameMatches.get(name);
  if (match === undefined) {
    match = matchName(name, truncated, current);
    nameMatches.set(name, match);
  }
  return match;
}

// For telling listings apart when saving. A name ending in "..." counts as cut off whatever
// its flag says, so the name alone gives the same answer as rematchNames.
export async function getItemOf(): Promise<ItemOf> {
  const current = await getCatalog();
  if (!current) return () => null; // not imported yet: names go by their text
  return (name) => matchOnce(name, false, current)?.itemId ?? null;
}

// The item a new row is saved with, from its name and its icon (row-identity.ts). None while
// the item list isn't imported.
export async function getRowIdentifier(): Promise<
  (row: Pick<ShopRow, 'name' | 'truncated' | 'iconIds'>) => ListingItem
> {
  const current = await getCatalog();
  if (!current) return () => ({ itemId: null, itemSource: null });
  return (row) =>
    listingItem(identifyRow(row, current, hasIcon), matchOnce(row.name, row.truncated, current));
}

// The rows with what each one's icon settled, for the scan panel to show the item as soon as
// the shop is read. Unchanged while the item list isn't imported.
export async function withIconVerdicts(rows: ShopRow[]): Promise<ShopRow[]> {
  const current = await getCatalog();
  if (!current) return rows;
  return rows.map((row): ShopRow => {
    const verdict = identifyRow(row, current, hasIcon);
    if (verdict.kind === 'name') return { ...row, byIcon: null };
    if (verdict.kind === 'disputed') return { ...row, byIcon: verdict };
    // identifyRow gives the id the name's entry prefers, so that's its first item.
    const { name } = current.byId.get(verdict.itemId)!.items[0];
    return { ...row, byIcon: { kind: 'icon', itemId: verdict.itemId, name } };
  });
}

// The items a name with no match could be. Empty while the item list isn't imported.
export async function getCandidatesOf(): Promise<(name: string) => CatalogItem[]> {
  const current = await getCatalog();
  if (!current) return () => [];
  return (name) => {
    let candidates = nameCandidates.get(name);
    if (!candidates) {
      candidates = candidatesFor(name, current);
      nameCandidates.set(name, candidates);
    }
    return candidates;
  };
}

// The item sources matching a name gives, so matching again may change them. A tooltip or an
// icon named the item outright, and a dispute waits for a tooltip: those are left alone.
const BY_NAME = ['exact', 'prefix', 'fuzzy'] as const;

// Matches every saved listing whose item came from its name, or that has none, again: after an
// item list import, or a change to the matching rules. Returns how many listings changed.
export async function rematchNames(): Promise<number> {
  const current = await getCatalog();
  if (!current) return 0;

  const names = await getDb()
    .select({
      name: priceRecords.itemNameRaw,
      truncated: sql<boolean>`bool_or(${priceRecords.nameTruncated})`,
    })
    .from(priceRecords)
    .where(or(isNull(priceRecords.itemSource), inArray(priceRecords.itemSource, [...BY_NAME])))
    .groupBy(priceRecords.itemNameRaw);
  if (names.length === 0) return 0;

  const itemIds: (number | null)[] = [];
  const sources: (string | null)[] = [];
  for (const { name, truncated } of names) {
    const match = matchOnce(name, truncated, current);
    itemIds.push(match?.itemId ?? null);
    sources.push(match?.method ?? null);
  }

  // One statement for every name: unnest turns the three arrays into rows. Only listings whose
  // item would change are written. Not synced: every device matches its own listings again.
  const { rowCount } = await inTransaction((tx) =>
    withoutSync(tx, () =>
      tx.query(
        `UPDATE price_records p SET item_id = u.item_id, item_source = u.source
         FROM unnest($1::text[], $2::int[], $3::text[]) AS u(name, item_id, source)
         WHERE p.item_name_raw = u.name
           AND (p.item_source IS NULL OR p.item_source = ANY($4::text[]))
           AND (p.item_id, p.item_source) IS DISTINCT FROM (u.item_id, u.source)`,
        [names.map(({ name }) => name), itemIds, sources, [...BY_NAME]],
      ),
    ),
  );
  return rowCount ?? 0;
}

// A hover tooltip showed this listing's full name: store its item on the listing's
// records in this visit (usually saved by an earlier capture, before you hovered).
// Records that already have an item from a tooltip keep it; one from the icon, or a
// dispute, gives way, because a tooltip names the item outright. Returns the item, under its
// name in the item list, or null when the title matches no item.
export async function identifyListing(
  visitId: number,
  listing: Listing,
  title: string,
): Promise<(ItemRef & { itemId: number }) | null> {
  const current = await getCatalog();
  if (!current) return null;
  const match = matchName(withoutEnhancement(title), false, current);
  if (!match) return null;

  const db = getDb();
  const visitSnapshots = db
    .select({ id: shopSnapshots.id })
    .from(shopSnapshots)
    .where(eq(shopSnapshots.visitId, visitId));
  // The same listing as listingKey() means: an unreadable price compares by its raw text.
  await db
    .update(priceRecords)
    .set({ itemId: match.itemId, itemSource: 'tooltip' })
    .where(
      and(
        inArray(priceRecords.snapshotId, visitSnapshots),
        or(isNull(priceRecords.itemSource), ne(priceRecords.itemSource, 'tooltip')),
        eq(priceRecords.itemNameRaw, listing.name),
        listing.bundle === null
          ? isNull(priceRecords.bundleSize)
          : eq(priceRecords.bundleSize, listing.bundle),
        listing.price === null
          ? and(isNull(priceRecords.price), eq(priceRecords.rawPriceText, listing.rawPrice))
          : eq(priceRecords.price, listing.price),
        eq(priceRecords.soldOut, listing.soldOut),
      ),
    );
  return { itemId: match.itemId, name: current.byId.get(match.itemId)!.items[0].name };
}

// Which item each of these scanned names means, for the scan panel to show the full or corrected
// name: the same match the save gave them, or would have, for a misread of a listing the visit
// already had, which isn't saved again. Unmatched names are left out.
export async function resolveNames(names: string[]): Promise<ResolvedName[]> {
  const current = await getCatalog();
  if (!current) return [];
  return names.flatMap((name): ResolvedName[] => {
    const match = matchOnce(name, false, current);
    if (!match) return [];
    const { name: itemName } = current.byId.get(match.itemId)!.items[0];
    return [{ nameRaw: name, itemId: match.itemId, itemName, method: match.method }];
  });
}

// Every item's name once, for reading the loot messages. Several items can share one (there are two
// Blue Potions): the one a scanned name would get too, so loot and prices mean the same item.
// Empty while the item list isn't imported.
export async function listItemNames(): Promise<NamedItem[]> {
  const current = await getCatalog();
  return current ? namedItems(current) : [];
}
