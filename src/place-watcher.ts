import type { MapReading, Point, Region, RgbaImage } from '../shared/types';
import { cropPixels, samePixels, toRgbaImage } from './image';
import { afterFade, NO_PLACE, withChannel, withMap, type Place } from './location';
import { minimapNameRegion, readChannelList, type ChannelList } from './place-reading';
import { findMinimap } from './template-match';

// How often to look at the game's windows. Twice in a row with the same name counts as
// settled, so a map shows up about a second after you arrive.
const LOOK_MS = 500;
// A hidden minimap is searched for this rarely, because that searches the whole frame.
const MINIMAP_SEARCH_MS = 5000;
// How long after the channel list was last seen a fade still counts as its doing. Long, to
// allow for a slow server: a cancelled pick only matters if a fade then leads to the same map.
const PICK_MS = 10_000;

// What the watcher needs from outside, passed in so a test can stand in for it.
export type PlaceWatcherIo = {
  findTitle: (pixels: ImageData, near: Point | null, wholeFrame: boolean) => Promise<Point | null>;
  readName: (name: RgbaImage) => Promise<MapReading | null>;
  now: () => number;
};

const GAME: PlaceWatcherIo = {
  findTitle: findMinimap,
  readName: (name) => window.shellApi.readMap(name),
  now: Date.now,
};

export type PlaceWatcher = {
  current: () => Place;
  // Where the minimap's title label and the map's name were found by the last look at it.
  minimap: () => { title: Point; name: Region } | null;
  fade: () => void;
  // Resolves with the channel list this look read, if it read one.
  look: (pixels: ImageData, shopOpen: boolean) => Promise<ChannelList | null>;
};

// Follows where you are during one scan, reporting each change. The game's own state is
// only ever watched: you open the list and show the minimap yourself.
export function createPlaceWatcher(
  onChange: (place: Place) => void,
  io: PlaceWatcherIo = GAME,
): PlaceWatcher {
  let place = NO_PLACE;
  let title: Point | null = null; // where the minimap's title bar was last found
  let lastLook = 0;
  let lastSearch = 0;
  let lastName: ImageData | null = null; // the name as the last look saw it
  let readName: ImageData | null = null; // the name as it was last read
  let seen: { title: Point; name: Region } | null = null; // the minimap, as the last look found it
  let list: { selected: number | null; at: number } | null = null; // the list when last seen

  const update = (next: Place) => {
    if (next === place) return;
    place = next;
    onChange(next);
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

  const lookAtMinimap = async (pixels: ImageData, now: number) => {
    const search = now - lastSearch >= MINIMAP_SEARCH_MS;
    if (search) lastSearch = now;
    const found = await io.findTitle(pixels, title, search);
    const region = found && minimapNameRegion(pixels, found);
    if (!found || !region) {
      lastName = null;
      seen = null;
      return;
    }
    title = found;
    seen = { title: found, name: region };

    // Only a name that stays put is read: while the game fades back in it's dim, and could
    // pass for another map. Reading is the slow part, so each new name is read once.
    const name = cropPixels(pixels, region);
    const settled = lastName !== null && samePixels(name, lastName);
    lastName = name;
    if (!settled || (readName && samePixels(name, readName))) return;
    readName = name;
    const reading = await io.readName(toRgbaImage(name));
    if (reading) update(withMap(place, reading));
  };

  return {
    current: () => place,
    minimap: () => seen,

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
      if (now - lastLook < LOOK_MS || (shopOpen && place.map !== null)) return read;
      lastLook = now;
      await lookAtMinimap(pixels, now);
      return read;
    },
  };
}
