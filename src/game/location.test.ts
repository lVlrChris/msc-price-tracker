import { describe, expect, it } from 'vitest';
import type { MapReading } from '../../shared/types';
import { afterFade, isMarket, NO_PLACE, placeWarning, withChannel, withMap } from './location';

const room = (name: string): MapReading => ({ mapId: 1, name, rawName: name });
const room3 = room('Free Market <3>');
const room7 = room('Free Market <7>');

describe('the current place', () => {
  it('remembers the map and channel it read', () => {
    const place = withChannel(withMap(NO_PLACE, room3), 18);
    expect(place).toEqual({ map: room3, channel: 18, fadedFrom: null });
  });

  it('knows nothing during a fade', () => {
    const place = afterFade(withChannel(withMap(NO_PLACE, room3), 18), 100);
    expect(place.map).toBeNull();
    expect(place.channel).toBeNull();
  });

  it('keeps the channel when the fade led to another map: you walked', () => {
    const faded = afterFade(withChannel(withMap(NO_PLACE, room3), 18), 100);
    expect(withMap(faded, room7)).toEqual({ map: room7, channel: 18, fadedFrom: null });
  });

  it('forgets the channel when the fade led to the same map: you changed channel', () => {
    const faded = afterFade(withChannel(withMap(NO_PLACE, room3), 18), 100);
    expect(withMap(faded, room3)).toEqual({ map: room3, channel: null, fadedFrom: null });
  });

  it('moves to the picked channel when the fade led to the same map', () => {
    const faded = afterFade(withChannel(withMap(NO_PLACE, room3), 18), 100, 20);
    expect(withMap(faded, room3).channel).toBe(20);
  });

  it('forgets the channel when the pick is the channel you were on: the real one was missed', () => {
    const faded = afterFade(withChannel(withMap(NO_PLACE, room3), 18), 100, 18);
    expect(withMap(faded, room3).channel).toBeNull();
  });

  it('ignores a pick when the fade led to another map: you cancelled and walked', () => {
    const faded = afterFade(withChannel(withMap(NO_PLACE, room3), 18), 100, 20);
    expect(withMap(faded, room7).channel).toBe(18);
  });

  it('forgets the channel when there was no map to compare with', () => {
    const faded = afterFade(withChannel(NO_PLACE, 18), 100);
    expect(withMap(faded, room7).channel).toBeNull();
  });

  it('keeps a channel read after the fade, whatever the map says', () => {
    const faded = afterFade(withChannel(withMap(NO_PLACE, room3), 18), 100);
    expect(withMap(withChannel(faded, 20), room3).channel).toBe(20);
  });

  it('treats several fades in a row as one', () => {
    const once = afterFade(withChannel(withMap(NO_PLACE, room3), 18), 100);
    expect(afterFade(once, 200)).toBe(once);
  });

  it('has nothing to forget when it knew nothing', () => {
    expect(afterFade(NO_PLACE, 100)).toBe(NO_PLACE);
  });

  it('updates the map without a fade', () => {
    expect(withMap(withChannel(withMap(NO_PLACE, room3), 18), room7).channel).toBe(18);
  });
});

describe('placeWarning', () => {
  it('says nothing when the map and channel are known', () => {
    expect(placeWarning(withChannel(withMap(NO_PLACE, room3), 18))).toBeNull();
  });

  it('asks for the channel', () => {
    expect(placeWarning(withMap(NO_PLACE, room3))).toEqual({
      problem: 'Shops are saved without a channel',
      fix: 'Open the channel list',
    });
  });

  it('asks for the minimap', () => {
    expect(placeWarning(withChannel(NO_PLACE, 18))?.fix).toBe('Show the minimap');
  });

  it('asks for both', () => {
    expect(placeWarning(NO_PLACE)).toEqual({
      problem: 'Shops are saved without a location',
      fix: 'Show the minimap, open the channel list',
    });
  });

  it('asks for another minimap size when the one shown hides the map', () => {
    expect(placeWarning(withChannel(NO_PLACE, 18), 'small')?.fix).toBe(
      'Press + on the minimap: this size hides the map',
    );
    expect(placeWarning(NO_PLACE, 'small')?.fix).toBe(
      'Press + on the minimap, open the channel list',
    );
  });

  it("doesn't mind the size while the map is known", () => {
    expect(placeWarning(withChannel(withMap(NO_PLACE, room3), 18), 'small')).toBeNull();
  });
});

describe('isMarket', () => {
  it('knows the market by its map ids, and by name when the id is unknown', () => {
    expect(
      isMarket({ mapId: 80002018, name: 'Free Market <18>', rawName: 'Free Market <18>' }),
    ).toBe(true);
    expect(isMarket({ mapId: 80002000, name: 'Free Market Entrance', rawName: 'x' })).toBe(true);
    expect(isMarket({ mapId: null, name: 'Free Market <?>', rawName: 'Free Market <?>' })).toBe(
      true,
    );
  });

  it('takes anywhere else for training', () => {
    expect(isMarket({ mapId: 100000000, name: 'Henesys', rawName: 'Henesys' })).toBe(false);
    expect(isMarket({ mapId: null, name: 'Free Marketplace', rawName: 'x' })).toBe(false);
  });
});
