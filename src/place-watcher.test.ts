import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { MapReading, Point } from '../shared/types';
import { createPlaceWatcher, type PlaceWatcherIo } from './place-watcher';

// Real frames: the minimap of two rooms, and the channel list on channel 18.
const FIXTURES = path.join(import.meta.dirname, '..', 'test', 'fixtures', 'location');
const load = (name: string) =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`))) as unknown as ImageData;
const room3 = load('minimap-room-3');
const room10 = load('minimap-room-10');
const channelList = load('channel-18-just-opened');
const picking20 = load('channel-18-selected-20-a');

const TITLE: Point = { x: 6, y: 7 }; // where the title label sits in the minimap crops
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
function watch() {
  const asked = { finds: [] as boolean[], reads: 0 };
  let time = 0;
  let frame: ImageData;
  const io: PlaceWatcherIo = {
    findTitle: async (_pixels, _near, wholeFrame) => {
      asked.finds.push(wholeFrame);
      return frame === room3 || frame === room10 ? TITLE : null;
    },
    readName: async () => {
      asked.reads++;
      return reading(frame === room3 ? 'Free Market <3>' : 'Free Market <10>');
    },
    now: () => time,
  };
  const watcher = createPlaceWatcher(() => {}, io);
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
    expect(asked.reads).toBe(0);
    await look(room3);
    await look(room3);
    expect(asked.reads).toBe(1);
    expect(watcher.current().map?.name).toBe('Free Market <3>');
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
    expect(asked.reads).toBe(2);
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
  });
});
