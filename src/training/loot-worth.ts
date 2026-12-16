import type { ItemFigures, Loot } from '../../shared/types';
import { countLabel, headline, type Headline } from '../prices/headline';
import { formatDay } from '../ui/format';

// What loot is worth today, and the order it's listed in. Pure, so it's unit-tested; the list only
// draws this (LootList.tsx).

// What one of an item brings in, and where that price comes from, in a few words.
export type LootPrice = { each: number; from: string };

// A lone listing this many times what an NPC pays isn't a price: 14,999 for a Blue Snail Shell
// (2), 11,111,111 for an Apple (2). Real ones with several listings stayed under 1,700, for rare
// throwing stars and gear (the user's data, 2026-12-16).
const SILLY = 1000;

type ShopPrice = Exclude<Headline, { kind: 'none' }>;

// Whether to count on a shop price that rests on little. One silly listing is easy to see through in
// the Prices view, but here it's multiplied by how many you found and decides the total.
function believable(shop: ShopPrice, { itemId, npcPrice }: ItemFigures): boolean {
  if (shop.kind !== 'last' && shop.strength === 'enough') return true;
  // An NPC pays nothing for arrows, so there's nothing to check them by, and shops list single
  // ones for thousands. For gear it says nothing: some of the best has no NPC price.
  const isGear = Math.floor(itemId / 1_000_000) === 1;
  if (npcPrice === 0) return isGear;
  const alone = shop.kind === 'last' || shop.counts.count === 1;
  // 1 is what the game fills in for scrolls, whatever they're worth.
  return !(alone && npcPrice !== null && npcPrice > 1 && shop.price > npcPrice * SILLY);
}

// The price the Prices view leads with, or what an NPC pays when that's more (you'd sell it there)
// or the shop price can't be believed. Null when neither is known.
export function lootPrice(item: ItemFigures): LootPrice | null {
  const { figures, npcPrice } = item;
  const npc = npcPrice ? { each: npcPrice, from: 'an NPC pays this' } : null;
  const shop = figures && headline(figures);
  if (!shop || shop.kind === 'none' || (npc && npc.each >= shop.price)) return npc;
  if (!believable(shop, item)) return npc;
  if (shop.kind === 'last')
    return { each: shop.price, from: `shop price on ${formatDay(shop.at)}` };
  return {
    each: shop.price,
    // One listing is one seller's hope: say so.
    from:
      shop.strength === 'low'
        ? `shop price, ${countLabel(shop.kind, shop.counts.count)}`
        : 'shop price',
  };
}

type LootItem = Loot['items'][number];
export type LootRow = LootItem & { price: LootPrice | null; worth: number | null };

export type LootPrices = ReadonlyMap<number, LootPrice | null>;

export function lootRows(items: LootItem[], prices: LootPrices): LootRow[] {
  return items.map((item) => {
    const price = (item.itemId !== null && prices.get(item.itemId)) || null;
    return { ...item, price, worth: price && Math.round(item.count * price.each) };
  });
}

// Everything with a price together; null when nothing has one.
export function totalWorth(rows: LootRow[]): number | null {
  const worths = rows.flatMap(({ worth }) => (worth === null ? [] : [worth]));
  return worths.length > 0 ? worths.reduce((sum, worth) => sum + worth, 0) : null;
}

// How much more a row must be worth than the one above to pass it. With two that are about equal,
// each drop would swap them.
const CLEARLY = 1.1;

const beats = (a: LootRow, b: LootRow) =>
  a.worth !== null && (b.worth === null || a.worth > b.worth * CLEARLY);

// The rows by worth, the most valuable first and what has no price last, moving as little as
// possible from the order they had (names): a row only passes another when it's clearly worth more.
// A new one starts at the bottom and goes up the same way.
export function arrange(rows: LootRow[], before: string[]): LootRow[] {
  const place = new Map(before.map((name, i) => [name, i]));
  const placeOf = (row: LootRow) => place.get(row.name) ?? Infinity;
  // Rows that weren't there before go by worth among themselves.
  const start = rows.toSorted((a, b) => {
    const [from, to] = [placeOf(a), placeOf(b)];
    return from === to ? (b.worth ?? -1) - (a.worth ?? -1) : from - to;
  });
  const arranged: LootRow[] = [];
  for (const row of start) {
    let at = arranged.length;
    while (at > 0 && beats(row, arranged[at - 1])) at--;
    arranged.splice(at, 0, row);
  }
  return arranged;
}
