import type { PlaceEvent } from '../../shared/types';
import type { Place } from './location';

// Writes down where you were, as events that are only ever added. A shop scanned before the channel
// is known can then get it later, once you open the channel list: the main process works out which
// shops you saw since the last moment you may have changed channel (electron/scan/place-log.ts).
//
// The place itself (location.ts) says where you are now. It can't say that, because it forgets what
// it knew at every fade, and says nothing about a fade while it knew nothing.

// The black of one fade is seen by several looks in a row, up to a second apart.
const SAME_FADE_MS = 1500;

export type PlaceLog = {
  start: (at: number) => void; // starts looking, or lost the game
  // The screen went black; `place` is what was known just before.
  fade: (place: Place, at: number) => void;
  changed: (place: Place, at: number) => void; // the place watcher's changes
  // Told when shops got their channel; returns the way to stop.
  onFilled: (listener: (channel: number, shops: number) => void) => () => void;
};

export function createPlaceLog(save: (event: PlaceEvent) => Promise<number>): PlaceLog {
  const listeners = new Set<(channel: number, shops: number) => void>();
  let mapName: string | null = null; // the map last written down
  let channel: number | null = null; // as the last change had it
  // A fade that the next map reading explains: another map means you walked, the same map that you
  // changed channel (withMap in location.ts).
  let open: { map: string; at: number } | null = null;
  let lastFade = -Infinity;

  // One at a time, in order: which shops get a channel depends on what came before it.
  let queue: Promise<void> = Promise.resolve();
  let missed = false; // an event wasn't saved, so the log can't be trusted up to here
  const write = (event: PlaceEvent) => {
    queue = queue.then(async () => {
      try {
        if (missed) await save({ kind: 'start', at: event.at });
        missed = false;
        const filled = await save(event);
        if (event.kind !== 'channel' || filled === 0) return;
        for (const listener of listeners) listener(event.channel, filled);
      } catch (error) {
        // Where you were is extra: the scan goes on, and those shops stay without a channel.
        if (!missed) console.error('Writing down the place failed:', error);
        missed = true;
      }
    });
  };
  const unsure = (at: number) => {
    open = null;
    write({ kind: 'channel-unsure', at: new Date(at) });
  };

  return {
    start(at) {
      open = null;
      write({ kind: 'start', at: new Date(at) });
    },

    fade(place, at) {
      const same = at - lastFade <= SAME_FADE_MS;
      lastFade = at;
      if (same) return;
      // With no map from before it to compare with, or two fades without one read in between,
      // there's no telling what happened.
      if (open || !place.map) unsure(at);
      else open = { map: place.map.name, at };
    },

    changed(place, at) {
      const { map } = place;
      if (map && open && !place.fadedFrom) {
        if (map.name === open.map) unsure(open.at);
        open = null;
      }
      if (map && map.name !== mapName) {
        mapName = map.name;
        write({ kind: 'map', mapId: map.mapId, mapNameRaw: map.rawName, at: new Date(at) });
      }
      const before = channel;
      channel = place.channel;
      if (channel === null || channel === before) return;
      // Read from the list before the map was: the fade may have been the change.
      if (open) unsure(open.at);
      // Another channel without a fade: the change went by unseen, some time before now.
      else if (before !== null) unsure(at);
      write({ kind: 'channel', channel, at: new Date(at) });
    },

    onFilled(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
