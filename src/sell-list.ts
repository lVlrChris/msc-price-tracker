import type { OwnedItem } from '../shared/types';
import { dataStrength, type DataStrength } from './data-strength';
import type { TargetPreset } from './target-presets';
import { typicalPrice } from './verdict';

// What you could sell and for how much. Pure, so it's unit-tested: the Inventory screen only
// draws this. See "The Inventory screen" in docs/inventory-plan.md.

const UNDERCUT = 0.01;
const TIDY_DIGITS = 3;
// Arrows and the like sell in bundles, for a fraction of a meso each.
const WHOLE_MESOS_FROM = 2;
// A listing this far below the next one stands alone. Measured on real data: 2 of 52 items, the
// same 2 anywhere from 0.5 to 0.7, and both plainly odd (200 next to 999, 999 next to 8,888).
// The median doesn't work for this: most items have a cheapest listing far below it.
const ALONE = 0.6;
const MIN_LISTINGS = 3;

// A price just under another, so yours is the shop buyers reach first: 1% under, at least 1 meso,
// and rounded down to 3 significant digits so it isn't 3,961.
export function suggestedPrice(under: number): number {
  if (under < WHOLE_MESOS_FROM) return Math.max(0.01, Math.floor(under * 99) / 100);
  const raw = Math.floor(under - Math.max(1, Math.floor(under * UNDERCUT)));
  const step = 10 ** Math.max(0, String(raw).length - TIDY_DIGITS);
  return Math.floor(raw / step) * step;
}

// How to put an item in the game's To sell box: one each, or in bundles for things that sell for
// less than 2 mesos each, since a price is whole mesos. The smallest bundle of 10, 100 or 1000
// that costs at least 10 mesos, so 0.44 each becomes 100 for 44.
const BUNDLES = [10, 100, 1000];
const MIN_BUNDLE_PRICE = 10;

export function listingFor(unitPrice: number): { bundle: number; price: number } {
  if (unitPrice >= WHOLE_MESOS_FROM) return { bundle: 1, price: unitPrice };
  const bundle =
    BUNDLES.find((size) => unitPrice * size >= MIN_BUNDLE_PRICE) ?? BUNDLES[BUNDLES.length - 1];
  return { bundle, price: Math.max(1, Math.floor(unitPrice * bundle)) };
}

export type SellRow = OwnedItem & {
  quantity: number; // carrying and in storage together
  cheapest: number | null; // cheapest asking price each this week, null without listings
  typical: number | null; // the median asking price each, placeholders left out
  soldFor: number | null; // the median sold price each, null without sales
  suggested: number | null; // each
  bundle: number; // items per bundle in the suggestion
  bundlePrice: number | null; // the suggested price of one bundle, in whole mesos
  worth: number | null; // what the whole stack brings in at the suggested price, whole bundles only
  strength: DataStrength;
  // The cheapest listing stands far below the next one, so it may be a misread or a dumped item.
  // Undercutting it would lose money, so the suggestion goes by the next one.
  oddlyCheap: boolean;
  // Undercutting would go below what an NPC pays (context.npcPrice), so the suggestion stops
  // there: an NPC would pay more than the market.
  atNpcPrice: boolean;
};

function toRow(item: OwnedItem): SellRow {
  const { unitPrices, asking } = item.context;
  const quantity = item.carrying + item.stored;
  const cheapest = unitPrices[0] ?? null;
  const next = unitPrices[1] ?? null;
  const oddlyCheap =
    unitPrices.length >= MIN_LISTINGS && cheapest !== null && cheapest < next! * ALONE;
  const under = oddlyCheap ? next : cheapest;
  const market = under === null ? null : suggestedPrice(under);
  const npc = item.context.npcPrice;
  const atNpcPrice = market !== null && npc !== null && market < npc;
  const suggested = atNpcPrice ? npc : market;
  const listing = suggested === null ? null : listingFor(suggested);
  const bundle = listing?.bundle ?? 1;
  const strength = dataStrength(asking);
  return {
    ...item,
    quantity,
    cheapest,
    typical: typicalPrice(unitPrices),
    soldFor: typicalPrice(item.soldPrices),
    suggested,
    bundle,
    bundlePrice: listing?.price ?? null,
    worth: listing === null ? null : Math.floor(quantity / bundle) * listing.price,
    strength,
    oddlyCheap,
    atNpcPrice,
  };
}

// The inventory's tabs, and the item list's name for what each holds.
export const TYPES: { label: string; category: string }[] = [
  { label: 'Equip', category: 'Equip' },
  { label: 'Use', category: 'Use' },
  { label: 'Set Up', category: 'Setup' },
  { label: 'Etc', category: 'Etc' },
];

// The buttons for a shop line's price, each per bundle: this week's prices as a seller wants them.
// Whole mesos, at least 1, as the game takes them.
export function sellPresets(row: SellRow, bundle: number): TargetPreset[] {
  const presets: TargetPreset[] = [];
  const add = (label: string, each: number | null) => {
    if (each !== null) presets.push({ label, price: Math.max(1, Math.round(each * bundle)) });
  };
  add(
    row.atNpcPrice
      ? 'Suggested, what an NPC pays'
      : row.oddlyCheap
        ? 'Suggested, under the next one'
        : 'Suggested, just under',
    row.suggested,
  );
  add('Cheapest now', row.cheapest);
  add('Typical asking', row.typical);
  add('Sold for', row.soldFor);
  // With nothing listed this week, the one figure left is the floor: never sell for less.
  if (row.suggested === null) add('What an NPC pays, the least', row.context.npcPrice);
  return presets;
}

// Best earners first; what has no price yet comes last, by name.
export function sellRows(items: OwnedItem[]): SellRow[] {
  return items.map(toRow).sort((a, b) => {
    if (a.worth === null && b.worth === null) return a.name.localeCompare(b.name);
    if (a.worth === null) return 1;
    if (b.worth === null) return -1;
    return b.worth - a.worth;
  });
}
