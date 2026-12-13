import { describe, expect, it } from 'vitest';
import type { FrameMoment, KeptFrame } from '../../shared/types';
import {
  COOLDOWN_MS,
  createFrameKeeper,
  MISSED_COOLDOWN_MS,
  SCROLL_COOLDOWN_MS,
} from './frame-keeper';

// A frame whose pixels are all `value`: frames with the same value count as the same frame.
function frame(value: number): ImageData {
  return {
    width: 1,
    height: 1,
    data: new Uint8ClampedArray([value, value, value, 255]),
  } as ImageData;
}

const details = (): Omit<KeptFrame, 'moments'> => ({
  sessionId: 1,
  capturedAt: new Date('2026-11-10T15:00:00Z'),
  readings: {
    shop: null,
    place: { map: null, channel: null },
    minimap: null,
    channelList: null,
    windows: { inventory: null, storage: null },
    grids: [],
    slotTooltip: null,
  },
});

function setup() {
  let time = 0;
  const saved: FrameMoment[][] = [];
  const keeper = createFrameKeeper({
    hash: async (pixels) => String(pixels.data[0]),
    keep: async (_image, kept) => {
      saved.push(kept.moments);
    },
    now: () => time,
  });
  return { keeper, saved, wait: (ms: number) => (time += ms) };
}

describe('createFrameKeeper', () => {
  it('keeps a moment again only after the cooldown', async () => {
    const { keeper, saved, wait } = setup();
    await keeper.offer(frame(1), ['channel-list'], details);
    wait(COOLDOWN_MS - 1);
    await keeper.offer(frame(2), ['channel-list'], details);
    wait(1);
    await keeper.offer(frame(3), ['channel-list'], details);
    expect(saved).toEqual([['channel-list'], ['channel-list']]);
  });

  it('keeps a scroll step again after a second', async () => {
    const { keeper, saved, wait } = setup();
    await keeper.offer(frame(1), ['inventory-scroll'], details);
    wait(SCROLL_COOLDOWN_MS - 1);
    await keeper.offer(frame(2), ['inventory-scroll'], details);
    wait(1);
    await keeper.offer(frame(3), ['inventory-scroll'], details);
    expect(saved).toEqual([['inventory-scroll'], ['inventory-scroll']]);
  });

  it('keeps a missed hover again after ten seconds', async () => {
    const { keeper, saved, wait } = setup();
    await keeper.offer(frame(1), ['slot-missed'], details);
    wait(MISSED_COOLDOWN_MS - 1);
    await keeper.offer(frame(2), ['slot-missed'], details);
    wait(1);
    await keeper.offer(frame(3), ['slot-missed'], details);
    expect(saved).toEqual([['slot-missed'], ['slot-missed']]);
  });

  it('times each kind of moment on its own', async () => {
    const { keeper, saved } = setup();
    await keeper.offer(frame(1), ['channel-list'], details);
    await keeper.offer(frame(2), ['channel-list', 'map'], details);
    expect(saved).toEqual([['channel-list'], ['map']]);
  });

  it('keeps a frame once for all its moments', async () => {
    const { keeper, saved } = setup();
    await keeper.offer(frame(1), ['inventory', 'map', 'inventory'], details);
    expect(saved).toEqual([['inventory', 'map']]);
  });

  it('skips a frame it already kept, without starting a cooldown', async () => {
    const { keeper, saved } = setup();
    await keeper.offer(frame(1), ['map'], details);
    await keeper.offer(frame(1), ['storage'], details);
    await keeper.offer(frame(2), ['storage'], details);
    expect(saved).toEqual([['map'], ['storage']]);
  });

  it('skips a frame offered while another is being saved', async () => {
    const { keeper, saved } = setup();
    const first = keeper.offer(frame(1), ['map'], details);
    expect(await keeper.offer(frame(2), ['storage'], details)).toEqual([]);
    expect(await first).toEqual(['map']);
    expect(saved).toEqual([['map']]);
  });

  it('only describes a frame it keeps', async () => {
    const { keeper } = setup();
    let described = 0;
    const counted = () => (described++, details());
    await keeper.offer(frame(1), ['map'], counted);
    await keeper.offer(frame(2), ['map'], counted);
    expect(described).toBe(1);
  });
});
