import type { ScannedShop, ScanShopInput, SettledRow, ShopReading } from './types.js';

// Your own shop, read from its window while it's open (docs/own-shop-plan.md).

// A look at a shop, and whether it's yours: then its rows are read and settled, and never saved as
// prices. They would pull the suggested price towards your own.
export type OwnShopInput = ScanShopInput & { mine?: boolean };

// A sale, as the game's Sold Items window writes it: the name may be cut off with "...".
export type SoldEntry = { name: string; buyer: string; count: number };

// What the Sold Items window shows: four rows of it at a time. `totals`: what everything sold for,
// and what you got after the game's fee; null while that row is scrolled out of sight or unsure.
export type SoldItems = {
  entries: SoldEntry[];
  totals: { sales: number; received: number } | null;
};

// A shop as read, and as settled, with the Sold Items window when that's open beside it.
export type OwnShopReading = ShopReading & { soldItems?: SoldItems | null };
export type OwnScannedShop = ScannedShop & { soldItems?: SoldItems | null };

// What your shop has for sale, as far as you've scrolled through it.
export type ShopStock = {
  rows: SettledRow[]; // in shop order, the ones that sold too
  complete: boolean; // the whole list was seen, top to bottom, with every row read
  soldItems: SoldItems; // from the Sold Items window, as far as you've scrolled through that
};
