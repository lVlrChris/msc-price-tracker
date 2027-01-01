import type { ShopStock, SoldEntry, SoldItems } from '../../shared/own-shop';
import type { SettledRow } from '../../shared/types';

// What sold from your own shop, from two places (docs/own-shop-plan.md): the rows the game greys out
// in the shop's list, with their prices, and the Sold Items window when you open it, with the buyers
// and what you got. Pure, so it's unit-tested.

const FEE = 0.03; // what the game keeps of a sale

export const NO_SALES: SoldItems = { entries: [], totals: null };

const keyOf = ({ name, buyer, count }: SoldEntry) => `${name}|${buyer}|${count}`;

// Adds a look at the window, which shows four rows at a time. Two sales that read the same are two
// only when one look shows both: a look can't tell a second one from the first seen again.
export function addSales(known: SoldItems, seen: SoldItems): SoldItems {
  const left = new Map<string, number>();
  for (const entry of known.entries) left.set(keyOf(entry), (left.get(keyOf(entry)) ?? 0) + 1);
  const fresh = seen.entries.filter((entry) => {
    const count = left.get(keyOf(entry)) ?? 0;
    left.set(keyOf(entry), count - 1);
    return count <= 0;
  });
  return { entries: [...known.entries, ...fresh], totals: seen.totals ?? known.totals };
}

export type ShopSales = {
  sold: { settled: SettledRow; buyers: string[] }[]; // the greyed-out rows, in shop order
  partly: Map<SettledRow, number>; // rows still for sale, and how many were bought from them
  others: SoldEntry[]; // sales that fit no row: it was taken out, or you haven't scrolled to it
  received: number; // after the fee
  exact: boolean; // `received` is the game's own figure
};

// Letters OCR mixes up in the game's font, so a name cut off elsewhere still fits.
const plain = (name: string) =>
  name
    .replace(/\.+$/, '')
    .toLowerCase()
    .replace(/[il1|]/g, 'l')
    .replace(/[o0]/g, 'o')
    .replace(/[^a-z0-9]/g, '');

const fits = (entry: SoldEntry, { name }: SettledRow) => {
  const start = plain(entry.name);
  return (
    start.length > 0 &&
    (entry.name.endsWith('.') ? plain(name).startsWith(start) : plain(name) === start)
  );
};

export const afterFee = (price: number) => price - Math.floor(price * FEE);

export function salesOf({ rows, soldItems }: ShopStock): ShopSales {
  const sold = rows
    .filter(({ row }) => row.soldOut)
    .map((settled) => ({ settled, buyers: [] as string[] }));
  const partly: ShopSales['partly'] = new Map();
  const others: SoldEntry[] = [];
  for (const entry of soldItems.entries) {
    const fitting = rows.filter((settled) => fits(entry, settled));
    const greyed = sold.filter(({ settled }) => fitting.includes(settled));
    if (fitting.length === 0) others.push(entry);
    else if (fitting.length > 1) {
      // Cut off, a name can fit several rows: no telling whose buyer it was. A greyed-out one
      // already says something sold.
      if (greyed.length === 0) others.push(entry);
    } else if (greyed.length === 1) {
      if (!greyed[0].buyers.includes(entry.buyer)) greyed[0].buyers.push(entry.buyer);
    } else partly.set(fitting[0], (partly.get(fitting[0]) ?? 0) + entry.count);
  }
  // The game's total is from when you last had its window open. Rows greyed out since then can make
  // it too low, and it has what the rows don't tell: bundles sold from a row still for sale.
  const counted = sold.reduce((sum, { settled }) => sum + afterFee(settled.row.price ?? 0), 0);
  const told = soldItems.totals?.received ?? 0;
  return { sold, partly, others, received: Math.max(counted, told), exact: told >= counted };
}
