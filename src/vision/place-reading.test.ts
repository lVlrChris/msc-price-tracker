import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import {
  isFade,
  minimapBarNameRegion,
  minimapNameRegion,
  readChannelList,
  type Pixels,
} from './place-reading';

// Cut from real game frames. The older minimap crops start 30 px below the frame's top. Most are
// screenshots; minimap-stream-* is what the scan really sees, with its colours shifted.
// minimap-small and minimap-bar-* are the minimap's two other sizes, from the frame's corner.
const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'location');
const load = (name: string): PNG =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));

// What each fixture shows (test/fixtures/location/expected.json).
type Expected = {
  minimaps: Record<string, { title: { x: number; y: number }; nameWidth: number | null }>;
  bars: Record<string, { buttons: { x: number; y: number }; nameWidth: number }>;
  channelLists: Record<string, { yours: number; selected: number }>;
};
const expected: Expected = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'),
);

// A flat image, for what the fixtures can't show.
function flat(width: number, height: number, value: number): Pixels {
  const data = new Uint8Array(width * height * 4).fill(value);
  return { width, height, data };
}

function paint(image: PNG, x: number, y: number, width: number, height: number, value: number) {
  for (let py = y; py < y + height; py++) {
    for (let px = x; px < x + width; px++) {
      const i = (py * image.width + px) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
    }
  }
}

describe('readChannelList', () => {
  it.each(Object.entries(expected.channelLists))(
    'finds your channel and the selected one in %s',
    (name, { yours, selected }) => {
      expect(readChannelList(load(name))).toMatchObject({ yours, selected });
    },
  );

  it('finds nothing without a channel list', () => {
    expect(readChannelList(load('minimap-room-3'))).toBeNull();
  });

  it("doesn't call the blue cell yours when a hidden cell could be the dark one", () => {
    const list = load('channel-18-just-opened');
    paint(list, 300, 72, 66, 18, 40);
    expect(readChannelList(list)).toMatchObject({ yours: null, selected: 18 });
  });
});

describe('isFade', () => {
  it('sees a black frame', () => {
    expect(isFade(flat(320, 180, 0))).toBe(true);
  });

  it('allows for something still lit', () => {
    const frame = load('channel-18-selected-19');
    paint(frame, 0, 0, frame.width, frame.height, 0);
    paint(frame, 0, 200, frame.width, 30, 255);
    expect(isFade(frame)).toBe(true);
  });

  it('passes over a normal frame', () => {
    expect(isFade(load('minimap-room-3'))).toBe(false);
    expect(isFade(load('channel-18-selected-20-a'))).toBe(false);
  });
});

describe('minimapNameRegion', () => {
  const title = { x: 6, y: 7 }; // where the title label sits in the crops

  it.each(Object.entries(expected.minimaps))(
    'follows the panel to its right edge in %s',
    (name, { title, nameWidth }) => {
      expect(minimapNameRegion(load(name), title)).toEqual(
        nameWidth === null
          ? null // the small size: the map with no name above it
          : { x: title.x + 43, y: title.y + 21, width: nameWidth, height: 29 },
      );
    },
  );

  it('gives nothing where there is no panel', () => {
    expect(minimapNameRegion(flat(320, 180, 90), title)).toBeNull();
  });
});

describe('minimapBarNameRegion', () => {
  it.each(Object.entries(expected.bars))(
    'follows the bar to its left end in %s',
    (name, { buttons, nameWidth }) => {
      expect(minimapBarNameRegion(load(name), buttons)).toEqual({
        x: buttons.x + 4 - nameWidth,
        y: buttons.y + 3,
        width: nameWidth,
        height: 14,
      });
    },
  );

  it('gives nothing where the buttons are on the full minimap', () => {
    // Where the bar's image fits that minimap best. Its title bar is white, not the bar's grey.
    expect(minimapBarNameRegion(load('minimap-small'), { x: 69, y: 2 })).toBeNull();
  });

  it('gives nothing where there is no bar', () => {
    expect(minimapBarNameRegion(flat(320, 40, 90), { x: 200, y: 0 })).toBeNull();
  });
});
