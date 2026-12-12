import type { Region } from '../../shared/types.js';

// Pixel positions relative to the top-left of src/assets/shop-buttons.png as found
// in the frame. Measured from real captures: MapleStory draws its UI pixel for pixel
// the same in every shop, so one measurement holds for all of them.
export const ROWS = {
  textX: -96, // text starts right of the item icon
  textWidth: 158,
  // Ends at x = 57. The longest name ends at 54, and this must stay inside what
  // rowIsCovered checks (up to 58): a tooltip's edge or the cursor just past that isn't
  // seen as covering the row, so in the crop it reads as a stray "|" on the name, and its
  // dark pixels make a sold-out row look unsold.
  nameWidth: 154,
  nameY: 99,
  priceY: 116,
  lineHeight: 15,
  pitch: 40, // each row is exactly 40 px below the previous one
  count: 6, // visible rows; you scroll for more
};

// Where the icon matcher's window starts in a row's icon cell (icon-matching.ts matchSlot).
// The cell's inside is 34 by 34 px from (-134, 98); an inventory slot's is 31 wide, so the
// window sits 1 px in. Fitted on the shop fixtures: 1 px either way gives the same answers.
// The next row's is ROWS.pitch below.
export const ICON = { x: -133, y: 99 };

export const TITLE: Region = { x: -124, y: -52, width: 480, height: 16 };
// Inside the seller's name label, clear of its light border.
export const SELLER: Region = { x: -125, y: 76, width: 81, height: 13 };

export function nameLine(slot: number): Region {
  return {
    x: ROWS.textX,
    y: ROWS.nameY + slot * ROWS.pitch,
    width: ROWS.nameWidth,
    height: ROWS.lineHeight,
  };
}

export function priceLine(slot: number): Region {
  return {
    x: ROWS.textX,
    y: ROWS.priceY + slot * ROWS.pitch,
    width: ROWS.textWidth,
    height: ROWS.lineHeight,
  };
}

// A hover tooltip opens just below and right of the cursor. Its box's top (where the
// fill starts, below the border) sits 23 to 65 px below the top of the hovered row,
// depending on where in the row's 40 px the cursor is. Measured on the fixtures, with a
// few px to spare. So the box's position narrows the hovered row down to one or two.
export const TOOLTIP = {
  rowsTop: 93, // top of slot 0: the list's top line
  minBelowRow: 20,
  maxBelowRow: 68,
  listLeft: -124, // the list's left edge, item icons included
  maxLeft: 80, // the cursor is over the list, so the box starts left of this
  titleY: 7, // the title line, relative to the box's top
  titleHeight: 16,
  border: 4, // dark, light and dark border lines, plus 1 px
};

// Relative to the button image, like everything here. x is the box's outer left edge,
// y the top of its fill.
export type TooltipBox = { x: number; y: number; width: number };

// The slots the cursor could be on.
export function tooltipSlots(box: TooltipBox): number[] {
  const slots: number[] = [];
  for (let slot = 0; slot < ROWS.count; slot++) {
    const below = box.y - (TOOLTIP.rowsTop + slot * ROWS.pitch);
    if (below >= TOOLTIP.minBelowRow && below <= TOOLTIP.maxBelowRow) slots.push(slot);
  }
  return slots;
}

// The first line: a small bullet, then the item's full name.
export function tooltipTitle(box: TooltipBox): Region {
  return {
    x: box.x + TOOLTIP.border,
    y: box.y + TOOLTIP.titleY,
    width: box.width - 2 * TOOLTIP.border,
    height: TOOLTIP.titleHeight,
  };
}
