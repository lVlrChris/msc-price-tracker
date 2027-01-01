import type { ScanShopInput, SettledRow } from './types';

// Your own shop, read from its window while it's open (docs/own-shop-plan.md).

// A look at a shop, and whether it's yours: then its rows are read and settled, and never saved as
// prices. They would pull the suggested price towards your own.
export type OwnShopInput = ScanShopInput & { mine?: boolean };

// What your shop has for sale, as far as you've scrolled through it.
export type ShopStock = {
  rows: SettledRow[]; // in shop order
  complete: boolean; // the whole list was seen, top to bottom, with every row read
};
