import type { ItemListing, ItemOverview, ItemRef } from '../../shared/types';
import { itemKey } from './item-ref';

// The card's window for figures and listings: a week.
export const DAYS = 7;

// A load younger than this is reused rather than asking the database again. Older ones
// still show at once; the card then loads again and swaps in the new figures.
const FRESH_MS = 15_000;

// How many items' cards are kept. Enough for the whole list (200 items, 100 names) and
// some from earlier searches; the oldest go first.
const KEEP = 400;

// How long the pointer rests on a list row before its card loads, ahead of the preload.
export const PREFETCH_DELAY_MS = 80;

// What the Prices card shows for one item. `at` is when it was loaded.
export type CardData = { overview: ItemOverview; listings: ItemListing[]; at: Date };

type Load = { promise: Promise<CardData>; started: number };

// Cards for Prices, loaded before you click. When the list arrives, preload loads every
// listed item's card, one at a time from the top; resting the pointer on a row loads that
// one first. A click then draws the card from what's already here.
// `fetch` and `now` are passed in so the tests can stand in for the database and the clock.
export function createCardLoader(
  fetch: (item: ItemRef) => Promise<CardData>,
  freshMs: number,
  keep: number,
  now: () => number = Date.now,
) {
  const loads = new Map<string, Load>(); // the latest load of each item, finished or not
  const cards = new Map<string, CardData>(); // the latest finished one, oldest first
  let preloadRun = 0; // bumped by each preload, so the one before it stops

  const fresh = (load: Load | undefined): load is Load =>
    load !== undefined && now() - load.started < freshMs;

  const keepCard = (key: string, card: CardData) => {
    cards.delete(key); // so setting it again moves it to the newest end
    cards.set(key, card);
    for (const oldest of cards.keys()) {
      if (cards.size <= keep) break;
      cards.delete(oldest);
      loads.delete(oldest);
    }
  };

  const load = (item: ItemRef): Promise<CardData> => {
    const key = itemKey(item);
    const kept = loads.get(key);
    if (fresh(kept)) return kept.promise;

    const started: Load = { promise: fetch(item), started: now() };
    loads.set(key, started);
    started.promise.then(
      (card) => {
        if (loads.get(key) === started) keepCard(key, card);
      },
      // A failed load isn't kept, so the next try asks again.
      () => {
        if (loads.get(key) === started) loads.delete(key);
      },
    );
    return started.promise;
  };

  return {
    load,

    // The item's card as last loaded, however long ago, for the card's first draw; null
    // if it was never loaded.
    peek(item: ItemRef): CardData | null {
      return cards.get(itemKey(item)) ?? null;
    },

    // Loads the cards of these items that were never loaded, in order, one at a time, so
    // a scan saving shops meanwhile barely notices. A new preload stops the one before.
    async preload(items: ItemRef[]): Promise<void> {
      const run = ++preloadRun;
      for (const item of items) {
        if (run !== preloadRun) return;
        if (cards.has(itemKey(item))) continue;
        // A failed one is left for the click, which tries again and shows the error.
        await load(item).catch(() => {});
      }
    },

    // New prices arrived from another device: the next load of any card asks again. The cards stay
    // for the first draw, as any older one does.
    outdate(): void {
      loads.clear();
    },

    // After a fix to one of its listings: no card from before the fix shows again.
    forget(item: ItemRef): void {
      loads.delete(itemKey(item));
      cards.delete(itemKey(item));
    },
  };
}

// Two questions at once: Promise.all waits for both, and fails if one does.
export const cardLoader = createCardLoader(
  async ({ itemId, name }) => {
    const ref = { itemId, name };
    const [overview, listings] = await Promise.all([
      window.shellApi.getItemOverview(ref),
      window.shellApi.getItemListings(ref, DAYS),
    ]);
    return { overview, listings, at: new Date() };
  },
  FRESH_MS,
  KEEP,
);
