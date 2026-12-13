import type { MapReading, MinimapSize, Point, Region, RgbaImage } from '../../shared/types';
import { cropPixels, samePixels, toRgbaImage } from './image';
import { afterFade, NO_PLACE, withChannel, withMap, type Place } from '../game/location';
import {
  minimapBarNameRegion,
  minimapNameRegion,
  readChannelList,
  type ChannelList,
} from './place-reading';
import { findMinimap, findMinimapBar } from './template-match';

// How often to look at the game's windows. Twice in a row with the same name counts as
// settled, so a map shows up about a second after you arrive.
const LOOK_MS = 500;
// A hidden minimap is searched for this rarely, because that searches the whole frame (once for
// its title label and once for the bar it shrinks to).
const MINIMAP_SEARCH_MS = 5000;
// How long after the channel list was last seen a fade still counts as its doing. Long, to
// allow for a slow server: a cancelled pick only matters if a fade then leads to the same map.
const PICK_MS = 10_000;
// A name already read is read again this often, and reported again: a read that failed, or a
// change the panel missed, catches up by itself. The same pixels cost nothing to read again
// (electron/reading/ocr.ts keeps what it read), only a failed read is tried for real.
const REREAD_MS = 10_000;

// What the watcher needs from outside, passed in so a test can stand in for it.
type Find = (pixels: ImageData, near: Point | null, wholeFrame: boolean) => Promise<Point | null>;

export type PlaceWatcherIo = {
  findTitle: Find; // the full and small minimap's title label
  findBar: Find; // the minimized minimap's buttons
  readName: (name: RgbaImage, size: 'full' | 'bar') => Promise<MapReading | null>;
  now: () => number;
};

const GAME: PlaceWatcherIo = {
  findTitle: findMinimap,
  findBar: findMinimapBar,
  readName: (name, size) => window.shellApi.readMap(name, size),
  now: Date.now,
};

// The minimap as a look found it. `title`: its title label, or for the bar, its buttons. `name`:
// where the map's name is, null at the small size, which doesn't show it.
export type SeenMinimap = { size: MinimapSize; title: Point; name: Region | null };

export type PlaceWatcher = {
  current: () => Place;
  // Told of each change from now on; returns the way to stop.
  subscribe: (listener: (place: Place) => void) => () => void;
  // The minimap as the last look at it found it; null when it wasn't on screen.
  minimap: () => SeenMinimap | null;
  fade: () => void;
  // Resolves with the channel list this look read, if it read one.
  look: (pixels: ImageData, shopOpen: boolean) => Promise<ChannelList | null>;
};

// Follows where you are, reporting each change. One serves the whole game panel, so the map and
// channel stay known when its view swaps: the training loop and, while it shows, the scan both
// feed it frames. The game's own state is only ever watched: you open the list and show the
// minimap yourself.
export function createPlaceWatcher(
  onChange: (place: Place) => void = () => {},
  io: PlaceWatcherIo = GAME,
): PlaceWatcher {
  let place = NO_PLACE;
  const listeners = new Set<(place: Place) => void>([onChange]);
  let busy = false; // a look at the minimap is under way, from one of the loops
  let title: Point | null = null; // where the minimap's title label was last found
  let bar: Point | null = null; // where the minimized minimap's buttons were last found
  let lastLook = 0;
  let lastSearch = 0;
  let lastName: ImageData | null = null; // the name as the last look saw it
  let readName: ImageData | null = null; // the name as it was last read
  let readAt = 0; // when it was
  let seen: SeenMinimap | null = null; // the minimap, as the last look found it
  let list: { selected: number | null; at: number } | null = null; // the list when last seen

  const update = (next: Place) => {
    if (next === place) return;
    place = next;
    for (const listener of listeners) listener(next);
  };

  // Every look, not every LOOK_MS: the last channel selected may only show for a moment.
  const lookAtList = (pixels: ImageData, now: number) => {
    const read = readChannelList(pixels);
    if (!read) return null;
    list = { selected: read.selected ?? list?.selected ?? null, at: now };
    if (read.yours !== null && read.yours !== place.channel) {
      update(withChannel(place, read.yours));
    }
    return read;
  };

  // The minimap at whichever size it's at. The title label first: the full and small sizes have
  // it, and the bar's buttons look much like theirs.
  const findMinimapAt = async (pixels: ImageData, search: boolean): Promise<SeenMinimap | null> => {
    const label = await io.findTitle(pixels, title, search);
    if (label) {
      title = label;
      const name = minimapNameRegion(pixels, label);
      return { size: name ? 'full' : 'small', title: label, name };
    }
    const buttons = await io.findBar(pixels, bar, search);
    const name = buttons && minimapBarNameRegion(pixels, buttons);
    if (!buttons || !name) return null;
    bar = buttons;
    return { size: 'bar', title: buttons, name };
  };

  const lookAtMinimap = async (pixels: ImageData, now: number) => {
    const search = now - lastSearch >= MINIMAP_SEARCH_MS;
    if (search) lastSearch = now;
    const found = await findMinimapAt(pixels, search);
    seen = found;
    // The small size shows no name: the map stays what it was until a fade says otherwise.
    if (!found?.name) {
      lastName = null;
      return;
    }

    // Only a name that stays put is read: while the game fades back in it's dim, and could
    // pass for another map. Reading is the slow part, so each new name is read once.
    const name = cropPixels(pixels, found.name);
    const settled = lastName !== null && samePixels(name, lastName);
    lastName = name;
    const again = now - readAt >= REREAD_MS;
    if (!settled || (!again && readName && samePixels(name, readName))) return;
    readName = name;
    readAt = now;
    const reading = await io.readName(toRgbaImage(name), found.size === 'bar' ? 'bar' : 'full');
    if (reading) update(withMap(place, reading));
  };

  return {
    current: () => place,
    minimap: () => seen,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    fade() {
      // The same name after a fade has to be read again: that's how a channel change shows.
      lastName = null;
      readName = null;
      const now = io.now();
      const picked = list && now - list.at <= PICK_MS ? list.selected : null;
      list = null;
      update(afterFade(place, now, picked));
    },

    // With a shop open only a missing map is worth the time: the scan is busy reading it.
    async look(pixels, shopOpen) {
      const now = io.now();
      const read = shopOpen ? null : lookAtList(pixels, now);
      if (busy || now - lastLook < LOOK_MS || (shopOpen && place.map !== null)) return read;
      lastLook = now;
      busy = true;
      try {
        await lookAtMinimap(pixels, now);
      } finally {
        busy = false;
      }
      return read;
    },
  };
}
