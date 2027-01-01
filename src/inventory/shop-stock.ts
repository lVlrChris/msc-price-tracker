import type { ScannedShop, SettledRow } from '../../shared/types';
import type { ShopStock } from '../../shared/own-shop';
import type { ListEnds } from '../scan/shop-scrollbar';
import { pricedBundle } from '../scan/stack';

// What your own shop has for sale, put together from looks at its window. It shows 6 rows at a time
// and you scroll it yourself, so each look is a stretch of the list. Where a stretch goes is told
// by the rows it shares with what's known: two identical listings are two rows, a listing you
// take out or reprice goes, and a stretch that shares nothing (a jump down the list) goes behind a
// gap until a look fills it. Pure, so it's unit-tested.

const WINDOW = 6; // rows on screen at once

// `null`: a row there that couldn't be read, under the cursor or a tooltip. GAP: rows may be missing.
const GAP = 'gap';
type Cell = SettledRow | null | typeof GAP;

export type Stock = { cells: Cell[]; top: boolean; bottom: boolean };
export const NO_STOCK: Stock = { cells: [], top: false, bottom: false };

function sameListing(a: SettledRow, b: SettledRow): boolean {
  const item =
    a.item.itemId !== null && b.item.itemId !== null
      ? a.item.itemId === b.item.itemId
      : a.row.name === b.row.name;
  return item && a.row.bundle === b.row.bundle && a.row.price === b.row.price;
}

// The rows on screen, top to bottom. Slots after the last row are empty: the list ends there.
function viewOf(shop: Pick<ScannedShop, 'rows' | 'coveredSlots'>): {
  cells: (SettledRow | null)[];
  ends: boolean;
} {
  const bySlot = new Map(shop.rows.map((settled) => [settled.row.slot, settled]));
  const count = Math.max(-1, ...bySlot.keys(), ...shop.coveredSlots) + 1;
  return {
    cells: Array.from({ length: count }, (_, slot) => bySlot.get(slot) ?? null),
    ends: count < WINDOW,
  };
}

// How many rows agree going from view[v] and known[k] in steps of `step`, until two differ or either
// runs out. A row that couldn't be read agrees with any, and counts for nothing. `clean`: nothing
// differed.
function run(view: Cell[], v: number, known: Cell[], k: number, step: 1 | -1) {
  let agreed = 0;
  for (; v >= 0 && v < view.length && k >= 0 && k < known.length; v += step, k += step) {
    const a = view[v];
    const b = known[k];
    if (b === GAP || a === GAP) break;
    if (a === null || b === null) continue;
    if (!sameListing(a, b)) return { agreed, clean: false };
    agreed++;
  }
  return { agreed, clean: true };
}

// Where in `known` the view's first row (step 1) or last row (step -1) is: the spot where most rows
// agree from there on. With two as good, one where nothing differs wins, then the one nearest `near`.
// Null when none agree.
function anchor(view: Cell[], known: Cell[], step: 1 | -1, near: number): number | null {
  let best: { at: number; score: number } | null = null;
  for (let at = 0; at < known.length; at++) {
    const { agreed, clean } = run(view, step === 1 ? 0 : view.length - 1, known, at, step);
    if (agreed === 0) continue;
    const score = agreed + (clean ? 0.5 : 0) - Math.abs(at - near) / 1000;
    if (!best || score > best.score) best = { at, score };
  }
  return best?.at ?? null;
}

// Adds a look to what's known: the rows from `from` up to `to` make way for the ones on screen.
export function addLook(
  stock: Stock,
  shop: Pick<ScannedShop, 'rows' | 'coveredSlots'>,
  ends: ListEnds,
): Stock {
  const { cells: view, ends: endsHere } = viewOf(shop);
  const { top } = ends;
  const bottom = ends.bottom || endsHere;
  if (view.length === 0) return { cells: [], top: true, bottom: true };
  // Nothing readable: no telling where it is.
  if (view.every((cell) => cell === null)) return stock;

  const known = stock.cells;
  const size = view.length;
  const seen = { top: stock.top || top, bottom: stock.bottom || bottom };
  const first = anchor(view, known, 1, 0);
  const last = anchor(view, known, -1, (first ?? 0) + size - 1);

  // Shares nothing with what's known, and isn't an end seen before (then that end changed): a jump.
  if (first === null && last === null && known.length > 0) {
    if (top && !bottom && !stock.top) return { cells: [...view, GAP, ...known], ...seen };
    if (!top && !(bottom && stock.bottom)) return { cells: [...known, GAP, ...view], ...seen };
  }

  let from = top ? 0 : first;
  let to = bottom ? known.length : last === null ? null : last + 1;
  from ??= startOf(known, last === null ? known.length : last + 1, size);
  if (to === null || to < from) {
    const gap = known.indexOf(GAP, from);
    to = Math.min(gap === -1 ? known.length : gap, from + size);
  }
  // A row that couldn't be read stays as it was known, unless rows came or went around it.
  const before = known.slice(from, to);
  const aligned = before.length === size || (before.length < size && to === known.length);
  const merged = view.map((cell, i): Cell => {
    const was = aligned ? before[i] : null;
    return cell ?? (was && was !== GAP ? was : null);
  });
  return { cells: [...known.slice(0, from), ...merged, ...known.slice(to)], ...seen };
}

// Where a view of `size` rows that ends before `to` starts: never across a gap.
function startOf(known: Cell[], to: number, size: number): number {
  const gap = to > 0 ? known.lastIndexOf(GAP, to - 1) : -1;
  return Math.max(gap + 1, to - size);
}

// What the panel shows of it.
export function stockOf({ cells, top, bottom }: Stock): Omit<ShopStock, 'soldItems'> {
  const rows = cells.filter((cell) => cell !== null && cell !== GAP);
  return { rows, complete: top && bottom && rows.length === cells.length };
}

// How many listings are for sale and how many sold, and what the first bring in if they all sell, before the game's fee.
export function stockTotal(rows: SettledRow[]): {
  count: number;
  sold: number;
  earns: number;
} {
  const forSale = rows.filter(({ row }) => !row.soldOut);
  return {
    count: forSale.length,
    sold: rows.length - forSale.length,
    earns: forSale.reduce((sum, { row }) => sum + (row.price ?? 0), 0),
  };
}

// The cheapest for-sale price this week in the shops you scanned, each, and whether it's under yours.
// Your own shop's rows are never saved, so they're not among them. Null when it can't be compared:
// sold, no price read, or the prices couldn't be looked up.
export function cheapestElsewhere({
  row,
  item,
  context,
}: SettledRow): { price: number | null; under: boolean } | null {
  if (row.price === null || row.soldOut || !context) return null;
  const price = context.unitPrices[0] ?? null;
  const yours = row.price / pricedBundle(row.bundle, item.itemId);
  return { price, under: price !== null && price < yours };
}
