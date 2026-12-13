import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { MapReading, Point } from '../../shared/types';
import type { Place } from '../game/location';
import { createPlaceWatcher, type PlaceWatcherIo } from './place-watcher';

// Real frames: the minimap of two rooms, at its small size, and as a bar, and the channel list on
// channel 18.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'location');
const load = (name: string) =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`))) as unknown as ImageData;
const room3 = load('minimap-room-3');
const room10 = load('minimap-room-10');
const small = load('minimap-small');
const bar18 = load('minimap-bar-room-18');
const channelList = load('channel-18-just-opened');
const picking20 = load('channel-18-selected-20-a');

const TITLE: Point = { x: 6, y: 7 }; // where the title label sits in the minimap crops
const SMALL_TITLE: Point = { x: 5, y: 6 }; // in minimap-small
const BUTTONS: Point = { x: 198, y: 0 }; // the bar's buttons, in minimap-bar-room-18
const reading = (name: string): MapReading => ({ mapId: 1, name, rawName: name });

// Only browsers have ImageData, and cropping makes new ones.
beforeAll(() => {
  globalThis.ImageData = class {
    width: number;
    height: number;
    data: Uint8ClampedArray;
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
      this.data = new Uint8ClampedArray(width * height * 4);
    }
  } as unknown as typeof ImageData;
});

// A watcher on a made-up game: looks are a second apart, the minimap is wherever the frame
// is one of the rooms, and its name reads as that room. Keeps count of what it was asked.
function watch(onChange: (place: Place) => void = () => {}) {
  const asked = { finds: [] as boolean[], barFinds: [] as boolean[], reads: [] as string[] };
  let time = 0;
  let frame: ImageData;
  const io: PlaceWatcherIo = {
    findTitle: async (_pixels, _near, wholeFrame) => {
      asked.finds.push(wholeFrame);
      if (frame === small) return SMALL_TITLE;
      return frame === room3 || frame === room10 ? TITLE : null;
    },
    findBar: async (_pixels, _near, wholeFrame) => {
      asked.barFinds.push(wholeFrame);
      return frame === bar18 ? BUTTONS : null;
    },
    readName: async (_name, size) => {
      asked.reads.push(size);
      if (frame === bar18) return reading('Free Market <18>');
      return reading(frame === room3 ? 'Free Market <3>' : 'Free Market <10>');
    },
    now: () => time,
  };
  const watcher = createPlaceWatcher(onChange, io);
  const look = async (pixels: ImageData, shopOpen = false) => {
    time += 1000;
    frame = pixels;
    await watcher.look(pixels, shopOpen);
  };
  return { watcher, look, asked };
}

describe('the place watcher', () => {
  it('reads a name once it has held still, and only once', async () => {
    const { watcher, look, asked } = watch();
    await look(room3);
    expect(asked.reads).toHaveLength(0);
    await look(room3);
    await look(room3);
    expect(asked.reads).toEqual(['full']);
    expect(watcher.current().map?.name).toBe('Free Market <3>');
  });

  it('reads a name it already read again every 10 seconds, and says it again', async () => {
    const changes: string[] = [];
    const { look, asked } = watch((place) => changes.push(place.map?.name ?? 'none'));
    for (let i = 0; i < 12; i++) await look(room3);
    expect(asked.reads).toEqual(['full', 'full']);
    expect(changes).toEqual(['Free Market <3>', 'Free Market <3>']);
  });

  it('reads the channel list as soon as it sees it', async () => {
    const { watcher, look } = watch();
    await look(channelList);
    expect(watcher.current().channel).toBe(18);
  });

  it('forgets the channel when a fade leads back to the same map', async () => {
    const { watcher, look, asked } = watch();
    await look(room3);
    await look(room3);
    await look(channelList);
    watcher.fade();
    await look(room3);
    await look(room3);
    expect(asked.reads).toHaveLength(2);
    expect(watcher.current()).toMatchObject({ channel: null, fadedFrom: null });
    expect(watcher.current().map?.name).toBe('Free Market <3>');
  });

  it('moves to the channel you picked when the list closes and the game fades', async () => {
    const { watcher, look } = watch();
    await look(room3);
    await look(room3);
    await look(picking20);
    expect(watcher.current().channel).toBe(18);
    watcher.fade();
    await look(room3);
    await look(room3);
    expect(watcher.current().channel).toBe(20);
  });

  it('drops a pick you cancelled', async () => {
    const { watcher, look } = watch();
    await look(room3);
    await look(room3);
    await look(picking20);
    for (let i = 0; i < 11; i++) await look(room3);
    watcher.fade();
    await look(room3);
    await look(room3);
    expect(watcher.current().channel).toBeNull();
  });

  it('keeps the channel when a fade leads to another map', async () => {
    const { watcher, look } = watch();
    await look(room3);
    await look(room3);
    await look(channelList);
    watcher.fade();
    await look(room10);
    await look(room10);
    expect(watcher.current().channel).toBe(18);
    expect(watcher.current().map?.name).toBe('Free Market <10>');
  });

  it('leaves a shop alone once it knows the map', async () => {
    const { look, asked } = watch();
    await look(room3);
    await look(room3);
    const finds = asked.finds.length;
    await look(room3, true);
    expect(asked.finds).toHaveLength(finds);
  });

  it('still looks for the map with a shop open when it has none', async () => {
    const { watcher, look } = watch();
    await look(room3, true);
    await look(room3, true);
    expect(watcher.current().map?.name).toBe('Free Market <3>');
  });

  it('searches the whole frame for a hidden minimap only now and then', async () => {
    const { look, asked } = watch();
    for (let i = 0; i < 10; i++) await look(channelList);
    expect(asked.finds.filter(Boolean)).toHaveLength(2);
    expect(asked.barFinds.filter(Boolean)).toHaveLength(2);
  });

  it('reads the name in the minimized bar', async () => {
    const { watcher, look, asked } = watch();
    await look(bar18);
    await look(bar18);
    expect(asked.reads).toEqual(['bar']);
    expect(watcher.current().map?.name).toBe('Free Market <18>');
    expect(watcher.minimap()).toEqual({
      size: 'bar',
      title: BUTTONS,
      name: { x: 4, y: 3, width: 198, height: 14 },
    });
  });

  it('says the minimap is at the size that hides the name, and keeps the map it knew', async () => {
    const { watcher, look, asked } = watch();
    await look(room3);
    await look(room3);
    await look(small);
    await look(small);
    expect(asked.reads).toHaveLength(1);
    expect(watcher.minimap()).toEqual({ size: 'small', title: SMALL_TITLE, name: null });
    expect(watcher.current().map?.name).toBe('Free Market <3>');
  });

  it("doesn't look for the bar while the title label is there", async () => {
    const { look, asked } = watch();
    await look(room3);
    await look(small);
    expect(asked.barFinds).toHaveLength(0);
  });
});
