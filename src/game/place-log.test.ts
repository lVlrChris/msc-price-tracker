import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapReading, PlaceEvent } from '../../shared/types';
import { afterFade, NO_PLACE, withChannel, withMap, type Place } from './location';
import { createPlaceLog, type PlaceLog } from './place-log';

const room = (number: number): MapReading => ({
  mapId: 80002000 + number,
  name: `Free Market <${number}>`,
  rawName: `Free Market <${number}>`,
});

describe('the place log', () => {
  let saved: string[];
  let log: PlaceLog;
  let place: Place;
  let save: ReturnType<typeof vi.fn<(event: PlaceEvent) => Promise<number>>>;

  // As game.ts wires it: a fade is told before the place forgets, a change after it.
  const fade = (at: number, picked: number | null = null) => {
    log.fade(place, at);
    const next = afterFade(place, at, picked);
    if (next !== place) log.changed((place = next), at);
  };
  const seeMap = (number: number, at: number) =>
    log.changed((place = withMap(place, room(number))), at);
  const seeChannel = (channel: number, at: number) =>
    log.changed((place = withChannel(place, channel)), at);
  // What was written, without the maps: "channel-unsure@100".
  const written = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    return saved.filter((line) => !line.startsWith('map'));
  };

  beforeEach(() => {
    saved = [];
    save = vi.fn(async (event: PlaceEvent) => {
      const what = event.kind === 'channel' ? ` ${event.channel}` : '';
      saved.push(`${event.kind}${what}@${event.at.getTime()}`);
      return 0;
    });
    log = createPlaceLog(save);
    place = NO_PLACE;
  });

  it('has a channel read later count for the maps you walked through', async () => {
    seeMap(3, 0);
    fade(10_000);
    seeMap(7, 11_000);
    seeChannel(5, 20_000);
    expect(await written()).toEqual(['channel 5@20000']);
  });

  it('is unsure from the fade on when the map stayed the same', async () => {
    seeMap(3, 0);
    fade(10_000);
    seeMap(3, 11_000);
    seeChannel(5, 20_000);
    expect(await written()).toEqual(['channel-unsure@10000', 'channel 5@20000']);
  });

  it('gives the channel you picked only to what came after the fade', async () => {
    seeMap(3, 0);
    seeChannel(5, 1000);
    fade(10_000, 20);
    seeMap(3, 11_000);
    expect(await written()).toEqual(['channel 5@1000', 'channel-unsure@10000', 'channel 20@11000']);
  });

  it('is unsure after a fade with no map known before it', async () => {
    fade(10_000);
    seeMap(3, 11_000);
    expect(await written()).toEqual(['channel-unsure@10000']);
  });

  it('is unsure after two fades with no map read in between', async () => {
    seeMap(3, 0);
    fade(10_000);
    fade(20_000);
    seeMap(7, 21_000);
    expect(await written()).toEqual(['channel-unsure@20000']);
  });

  it('takes the looks at one black screen as one fade', async () => {
    seeMap(3, 0);
    for (const at of [10_000, 10_100, 11_100, 12_100]) fade(at);
    seeMap(7, 13_000);
    expect(await written()).toEqual([]);
  });

  it('is unsure when the channel is read after a fade before the map is', async () => {
    seeMap(3, 0);
    fade(10_000);
    seeChannel(5, 11_000);
    seeMap(7, 12_000);
    expect(await written()).toEqual(['channel-unsure@10000', 'channel 5@11000']);
  });

  it('is unsure when the channel turns out to be another one', async () => {
    seeMap(3, 0);
    seeChannel(5, 1000);
    seeChannel(6, 60_000);
    expect(await written()).toEqual(['channel 5@1000', 'channel-unsure@60000', 'channel 6@60000']);
  });

  it('writes a map down once', async () => {
    seeMap(3, 0);
    seeMap(3, 10_000);
    await written();
    expect(saved).toEqual(['map@0']);
  });

  it('starts over after an event that was not saved', async () => {
    save.mockRejectedValueOnce(new Error('busy'));
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    log.start(0);
    seeChannel(5, 1000);
    expect(await written()).toEqual(['start@1000', 'channel 5@1000']);
    expect(said).toHaveBeenCalledTimes(1);
    said.mockRestore();
  });

  it('says how many shops got their channel', async () => {
    const filled = vi.fn();
    log.onFilled(filled);
    save.mockResolvedValue(3);
    seeMap(3, 0);
    seeChannel(5, 1000);
    await written();
    expect(filled.mock.calls).toEqual([[5, 3]]);
  });
});
