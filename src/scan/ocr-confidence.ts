import type { ShopRow } from '../../shared/types';

// Below this OCR score a reading gets a mark in the scan panel and the overlay, and an
// apricot score in the item screen's listings table: probably worth checking.
export const LOW_CONFIDENCE = 70;

// Whether a read row needs a look: a price it can't trust, or a name no item was found for.
// A name that is an item is settled, whatever OCR scored it.
export function isUnsure(row: ShopRow, nameUnknown: boolean): boolean {
  return row.price === null || row.priceConfidence < LOW_CONFIDENCE || nameUnknown;
}
