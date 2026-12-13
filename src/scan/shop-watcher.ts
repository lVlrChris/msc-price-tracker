import type { Point, ShopMatch, ShopTemplate } from '../../shared/types';
import { isOwnShop } from './own-shop';
import type { Pixels } from '../vision/place-reading';
import { findShop, findShopNear, MATCH_THRESHOLD } from '../vision/template-match';

// Whether a shop window is open, whose (yours or someone else's) and where. One serves the whole
// game panel (src/game/game.ts), so the scan and training share where shops open: training finds one
// outside the market, the scan takes over and checks the same spot first.

// How long no shop has been found before it counts as closed. A look can miss an open shop (the
// cursor over its buttons), and each swap of the panel's view starts it afresh.
export const SHOP_GONE_MS = 2000;

// What the watcher needs from outside, passed in so a test can stand in for it.
export type ShopWatcherIo = {
  // The shop around `near` only, or null below the match threshold: a millisecond or two.
  findNear: (frame: ImageData, template: ShopTemplate, near: Point) => Promise<ShopMatch | null>;
  // The best spot in the whole frame, whatever it scores: about 165 ms.
  findBest: (frame: ImageData, template: ShopTemplate) => Promise<ShopMatch>;
  isOwn: (frame: Pixels, layoutOrigin: Point) => boolean;
  now: () => number;
};

const GAME: ShopWatcherIo = {
  findNear: findShopNear,
  findBest: (frame, template) => findShop(frame, template, null),
  isOwn: isOwnShop,
  now: Date.now,
};

export type ShopSighting = {
  // 'mine': your own shop; 'theirs': someone else's; null: no shop at the best spot.
  whose: 'mine' | 'theirs' | null;
  match: ShopMatch; // in the frame's pixels: where the shop is, or the best spot there was
  open: boolean; // a shop, or one seen less than SHOP_GONE_MS ago
  wholeDue: boolean; // a search of the whole frame was due: it ran if the last spot had none
};

export type ShopLook = {
  // Where the frame's pixels start in the window, for a part of it grabbed around an open shop;
  // null for the whole window. A part is only checked around the last spot.
  area: Point | null;
  // While no one else's shop is open, how long between searches of the whole frame. The looks
  // in between check only where the last shop was: shops open in the same spot.
  wholeEvery: number;
};

export type ShopWatcher = {
  // Null when the last spot has no shop and no search of the whole frame was due: nothing is
  // known about this frame (a part of the window says nothing beyond its shop).
  look: (frame: ImageData, template: ShopTemplate, how: ShopLook) => Promise<ShopSighting | null>;
  anchor: () => Point | null; // where a shop's anchor was last found, in the window
  seenAt: () => number; // when a shop, yours or another's, was last found
  // Counts a shop as just seen: a view that comes up for a shop gives it time to be found.
  holdOpen: () => void;
};

export function createShopWatcher(io: Partial<ShopWatcherIo> = {}): ShopWatcher {
  const { findNear, findBest, isOwn, now } = { ...GAME, ...io };
  let anchor: Point | null = null; // kept while no shop is open: the next one opens there
  let lastWhole = -Infinity; // the first look searches the whole frame
  let seenAt = now();
  // Someone else's shop was open at the last look: if it isn't at its spot now, it moved or closed,
  // and the whole frame is searched at once rather than within `wholeEvery`.
  let theirs = false;

  return {
    async look(frame, template, { area, wholeEvery }) {
      const wholeDue = !area && (theirs || now() - lastWhole >= wholeEvery);
      if (wholeDue) lastWhole = now();
      const offset = area ?? { x: 0, y: 0 };
      const near = anchor && { x: anchor.x - offset.x, y: anchor.y - offset.y };
      // A failed check there is no problem: the whole frame comes within `wholeEvery`.
      let match = near ? await findNear(frame, template, near).catch(() => null) : null;
      if (!match && !wholeDue) return null;
      match ??= await findBest(frame, template);
      // Asked whatever the score: the anchor is the visitor's buttons, and on yours it scores just
      // around the threshold (0.908 open, 0.899 before Open Store), but its best spot is still your
      // buttons. The labels decide.
      const mine = isOwn(frame, match.layoutOrigin);
      const whose = mine ? 'mine' : match.score >= MATCH_THRESHOLD ? 'theirs' : null;
      theirs = whose === 'theirs';
      const at = now();
      if (whose) {
        seenAt = at;
        anchor = { x: match.anchor.x + offset.x, y: match.anchor.y + offset.y };
      }
      return { whose, match, open: whose !== null || at - seenAt < SHOP_GONE_MS, wholeDue };
    },
    anchor: () => anchor,
    seenAt: () => seenAt,
    holdOpen() {
      seenAt = now();
    },
  };
}
