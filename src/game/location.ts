import type { MapReading, MinimapSize } from '../../shared/types';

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

// The Free Market: its rooms and its entrance, all "Free Market …" on Hidden Street (ids 80002000
// and up). By name too, for a reading the map list doesn't know, or a room whose number wasn't sure.
export function isMarket(map: MapReading): boolean {
  return (
    (map.mapId !== null && map.mapId >= 80002000 && map.mapId < 80003000) ||
    /^Free Market\b/.test(map.name)
  );
}

// What to do for a map: show the minimap, or, at the size that hides the name, change its size.
// + makes it full size, which is what you'd see most; − makes it the bar, which names it too.
export function minimapFix(minimap: MinimapSize | null): string {
  return minimap === 'small'
    ? 'Press + on the minimap: this size hides the map'
    : 'Show the minimap';
}

// What a shop saved now would be missing, and what to do about it; null when nothing is.
// Short, because the scan panel shows each on one line. `minimap`: its size, as last seen.
export function placeWarning(
  { map, channel }: Place,
  minimap: MinimapSize | null = null,
): { problem: string; fix: string } | null {
  if (map === null && channel === null) {
    const fix = minimap === 'small' ? 'Press + on the minimap' : 'Show the minimap';
    return { problem: 'Shops are saved without a location', fix: `${fix}, open the channel list` };
  }
  if (map === null) return { problem: 'Shops are saved without a map', fix: minimapFix(minimap) };
  if (channel === null) {
    return { problem: 'Shops are saved without a channel', fix: 'Open the channel list' };
  }
  return null;
}
