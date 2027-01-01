import type { Point } from '../../shared/types';
import type { Pixels } from '../vision/place-reading';

// Which end of a shop's list is on screen, from its scrollbar. Your own shop's rows are put together
// from several looks (src/inventory/shop-stock.ts), and only the ends say that nothing comes before
// or after them.
//
// Measured down one column of the scrollbar, relative to the button image (shop-buttons.png), on
// every shop fixture, stream frames and exact ones: the up arrow's blue starts at 98, the thumb's
// at 111 or 112 with the list at its top and at 297 or 298 at its bottom. A shop with 18 items
// scrolls 12 rows, so a row is at least 15 px. A list that needs no scrolling has grey arrows.

const X = 76;
const ARROW = { from: 97, to: 107 };
const TRACK = { from: 109, to: 318 };
const THUMB_TOP = { first: 113, last: 295 }; // at most, at the top; at least, at the bottom
const MIN_THUMB = 7; // px of blue in one run; the arrow's and the thumb's own marks are shorter

export type ListEnds = { top: boolean; bottom: boolean };

export function listEnds(frame: Pixels, origin: Point): ListEnds {
  const isBlue = (y: number) => {
    const at = ((origin.y + y) * frame.width + origin.x + X) * 4;
    const red = frame.data[at];
    const blue = frame.data[at + 2];
    return blue - red > 70 && blue > 110;
  };
  let arrow = false;
  for (let y = ARROW.from; y <= ARROW.to; y++) arrow ||= isBlue(y);
  if (!arrow) return { top: true, bottom: true };

  let start = TRACK.from;
  for (let y = TRACK.from; y <= TRACK.to; y++) {
    if (!isBlue(y)) start = y + 1;
    else if (y - start + 1 >= MIN_THUMB) {
      return { top: start <= THUMB_TOP.first, bottom: start >= THUMB_TOP.last };
    }
  }
  return { top: false, bottom: false }; // the thumb is covered: by a tooltip, or the cursor
}
