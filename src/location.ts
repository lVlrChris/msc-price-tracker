import type { MapReading } from '../shared/types';

// Where the scan thinks you are. Both are remembered between readings, because the channel
// list is only open for a moment and the minimap can be hidden. docs/map-plan.md has the
// reasoning. `fadedFrom` is what was known before a fade, until a map reading settles it.
export type Place = {
  map: MapReading | null;
  channel: number | null;
  fadedFrom: {
    map: MapReading | null;
    channel: number | null;
    picked: number | null; // the channel selected in the list just before the fade
    at: number;
  } | null;
};

export const NO_PLACE: Place = { map: null, channel: null, fadedFrom: null };

// The screen went black: you may be anywhere now, so nothing counts until a reading says so.
// A fade that follows another with no reading in between keeps what was known before both.
export function afterFade(place: Place, at: number, picked: number | null = null): Place {
  if (place.fadedFrom || (place.map === null && place.channel === null)) return place;
  const { map, channel } = place;
  return { map: null, channel: null, fadedFrom: { map, channel, picked, at } };
}

// A fade alone can't tell walking from changing channel, but the map can: changing channel
// leaves you on the same map. So a different map keeps the channel, and the same map means
// you're on the channel you picked. A pick of the channel you were on says the real pick
// went by unseen. Without a pick it's lost, as it is with no map from before the fade to
// compare with: asking again is better than a wrong channel.
export function withMap(place: Place, map: MapReading): Place {
  const before = place.fadedFrom;
  if (!before) return { ...place, map };
  if (place.channel !== null || before.map === null) {
    return { map, channel: place.channel, fadedFrom: null };
  }
  if (before.map.name !== map.name) return { map, channel: before.channel, fadedFrom: null };
  return { map, channel: before.picked === before.channel ? null : before.picked, fadedFrom: null };
}

export function withChannel(place: Place, channel: number): Place {
  return { ...place, channel };
}

// What a shop saved now would be missing, and what to do about it; null when nothing is.
// Short, because the scan panel shows each on one line.
export function placeWarning({ map, channel }: Place): { problem: string; fix: string } | null {
  if (map === null && channel === null) {
    return {
      problem: 'Shops are saved without a location',
      fix: 'Show the minimap, open the channel list',
    };
  }
  if (map === null) return { problem: 'Shops are saved without a map', fix: 'Show the minimap' };
  if (channel === null) {
    return { problem: 'Shops are saved without a channel', fix: 'Open the channel list' };
  }
  return null;
}
