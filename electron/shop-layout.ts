import type { Region } from '../shared/types.js';

// Pixel positions relative to the top-left of src/assets/shop-buttons.png as found
// in the frame. Measured from real captures: MapleStory draws its UI pixel for pixel
// the same in every shop, so one measurement holds for all of them.
export const ROWS = {
  textX: -96, // text starts right of the item icon
  textWidth: 158,
  nameY: 99,
  priceY: 116,
  lineHeight: 15,
  pitch: 40, // each row is exactly 40 px below the previous one
  count: 6, // visible rows; you scroll for more
};

export const TITLE: Region = { x: -124, y: -52, width: 480, height: 16 };
// Inside the seller's name label, clear of its light border.
export const SELLER: Region = { x: -125, y: 76, width: 81, height: 13 };

export function nameLine(slot: number): Region {
  return { x: ROWS.textX, y: ROWS.nameY + slot * ROWS.pitch, width: ROWS.textWidth, height: ROWS.lineHeight };
}

export function priceLine(slot: number): Region {
  return { x: ROWS.textX, y: ROWS.priceY + slot * ROWS.pitch, width: ROWS.textWidth, height: ROWS.lineHeight };
}
