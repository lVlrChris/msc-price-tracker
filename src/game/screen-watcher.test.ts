import { describe, expect, it } from 'vitest';
import type { Region, ShopMatch, ShopTemplate } from '../../shared/types';
import type { CaptureShare, CaptureStream } from './capture';
import { NO_PLACE } from './location';
import type { PlaceWatcher } from '../vision/place-watcher';
import { createScreenWatcher, SLOW_PACE, type Facts, type Pace } from './screen-watcher';
import { createShopWatcher } from '../scan/shop-watcher';

// The screen watcher on a made-up game that draws a frame every 70 ms, about what the real one
// sends. What's on screen is a flag (a shop open or not), and the watchers and readers stand in
// for the real ones: what's tested is when it grabs what, and who it tells.

const FRAME_MS = 70;
const WINDOW = { width: 1366, height: 768 };
const SHOP_PART: Region = { x: 100, y: 50, width: 700, height: 600 };
const TEMPLATE = { anchor: '', offset: SHOP_PART, layoutOrigin: { x: 0, y: 0 } } as ShopTemplate;
const FAST: Pace = { fast: true, wholeOnly: false, measure: false };

// Lets the test's own timers run between looks: every wait here is over at once.
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const match = (score: number): ShopMatch => ({
  score,
  anchor: { x: 240, y: 110 },
  region: SHOP_PART,
  layoutOrigin: { x: 240, y: 110 },
});

function fakeGame() {
  let time = 0;
  const screen = { shop: null as 'theirs' | 'mine' | null };
  const grabs: { at: number; area: Region | null }[] = [];
  const searches = { whole: 0 };

  const stream: CaptureStream = {
    async grab(area = null) {
      grabs.push({ at: time, area });
      const size = area ?? WINDOW;
      return {
        capturedAt: new Date(time),
        pixels: { width: size.width, height: size.height } as ImageData,
        ageMs: 0,
        helperMs: 0,
        area,
      };
    },
    async nextFrame() {
      time += FRAME_MS;
      await tick();
    },
    lastFrameAt: () => time,
    setMaxFrameRate: async () => {},
    close: () => {},
  };
  const capture: CaptureShare = { open: async () => stream };
  const place = {
    current: () => NO_PLACE,
    subscribe: () => () => {},
    minimap: () => null,
    fade: () => {},
    look: async () => null,
  } as PlaceWatcher;
  const shops = createShopWatcher({
    findNear: async () => (screen.shop ? match(screen.shop === 'mine' ? 0.91 : 1) : null),
    findBest: async () => {
      searches.whole++;
      return match(screen.shop === 'theirs' ? 1 : screen.shop === 'mine' ? 0.9 : 0.3);
    },
    isOwn: () => screen.shop === 'mine',
    now: () => time,
  });

  const watcher = createScreenWatcher(
    { capture, place, shops },
    {
      findGame: async () => ({ id: 'game', name: 'MapleStory', thumbnail: '' }),
      template: () => TEMPLATE,
      setGame: () => {},
      onGameInFront: () => () => {},
      // Frames come every 70 ms, so the 500 ms cap on waiting for one never runs out.
      sleep: (ms) => {
        if (ms === 500) return new Promise(() => {});
        time += ms;
        return tick();
      },
      now: () => time,
      isFade: () => false,
      shopArea: async () => SHOP_PART,
      findExpLabel: async () => ({ x: 10, y: 700 }),
      readExpLine: () => ({ exp: 1638, percent: 2.24 }),
      messageReader: async () => () => [],
      grids: { findAnchor: async () => null, now: () => time },
      startLook: () => {
        throw new Error('not measuring');
      },
    },
  );

  // Runs `count` looks at `pace`, returning what each listener was told.
  async function run(count: number, pace: Pace, during?: (look: number) => void) {
    const told = {
      looked: [] as Facts['looked'][],
      shop: [] as Facts['shop'][],
      exp: [] as Facts['exp'][],
    };
    let looks = 0;
    let done!: () => void;
    const finished = new Promise<void>((resolve) => (done = resolve));
    const stops = [
      watcher.on('shop', (fact) => void told.shop.push(fact)),
      watcher.on('exp', (fact) => void told.exp.push(fact)),
      watcher.on('looked', (fact) => {
        told.looked.push(fact);
        looks++;
        during?.(looks);
        if (looks === count) done();
      }),
    ];
    watcher.setPace(pace);
    watcher.start();
    await finished;
    await watcher.stop();
    for (const stop of stops) stop();
    return told;
  }

  return { screen, grabs, searches, run, watcher, time: () => time };
}

describe('the screen watcher', () => {
  it("grabs only an open shop's part of the window, and the whole of it every 500 ms", async () => {
    const game = fakeGame();
    game.screen.shop = 'theirs';
    const { looked } = await game.run(140, FAST);

    const whole = game.grabs.filter((grab) => !grab.area);
    const parts = game.grabs.filter((grab) => grab.area);
    expect(parts.length).toBeGreaterThan(whole.length * 5);
    for (const [i, grab] of whole.entries()) {
      if (i > 0) expect(grab.at - whole[i - 1].at).toBeGreaterThanOrEqual(500);
    }
    // As fast as the game draws: a look a frame, about 14 a second.
    const seconds = game.time() / 1000;
    expect(looked.length / seconds).toBeGreaterThan(13);
    expect(game.searches.whole).toBe(1); // the first look; after that only its spot
  });

  it('grabs the whole window at once when the shop leaves its part', async () => {
    const game = fakeGame();
    game.screen.shop = 'theirs';
    const { shop } = await game.run(20, FAST, (look) => {
      if (look === 10) game.screen.shop = null;
    });
    // The look after it closed: its part first, then the whole window, searched at once.
    const closedAt = shop.findIndex((fact) => fact.sighting.whose === null);
    expect(shop[closedAt].frame.area).toBeNull();
    const both = game.grabs.some((grab, i, all) => {
      const next = all[i + 1];
      return grab.area !== null && next?.area === null && next.at === grab.at;
    });
    expect(both).toBe(true);
    expect(shop[closedAt].sighting.open).toBe(true); // closed less than 2 seconds ago
  });

  it('grabs only whole frames while collecting test frames', async () => {
    const game = fakeGame();
    game.screen.shop = 'theirs';
    await game.run(30, { ...FAST, wholeOnly: true });
    expect(game.grabs.every((grab) => grab.area === null)).toBe(true);
  });

  it("tells about your own shop on every look, and grabs it whole: it isn't read", async () => {
    const game = fakeGame();
    game.screen.shop = 'mine';
    const { shop, looked } = await game.run(20, FAST);
    expect(shop.every((fact) => fact.sighting.whose === 'mine')).toBe(true);
    expect(shop).toHaveLength(20);
    expect(looked.every((fact) => fact.kind === 'own-shop')).toBe(true);
    expect(game.grabs.every((grab) => grab.area === null)).toBe(true);
  });

  it('looks once a second while the scan is away, the whole window searched every 3', async () => {
    const game = fakeGame();
    const { looked, exp, shop } = await game.run(12, SLOW_PACE);
    expect(game.time()).toBeGreaterThanOrEqual(11_000);
    expect(game.time()).toBeLessThan(13_000);
    expect(looked.every((fact) => fact.kind === 'glance' || fact.kind === 'no-shop')).toBe(true);
    expect(game.searches.whole).toBe(4); // at 0, 3, 6 and 9 seconds
    expect(shop).toHaveLength(4);
    expect(exp).toHaveLength(12); // the EXP line on every look
  });

  it('looks at the messages about 5 times a second, only their corner, but not with a shop open', async () => {
    const game = fakeGame();
    const told: Facts['messages'][] = [];
    const stop = game.watcher.on('messages', (fact) => void told.push(fact));
    await game.run(10, SLOW_PACE);
    const corners = game.grabs.filter((grab) => grab.area !== null);
    expect(corners.length).toBeGreaterThan(5);
    expect(corners.every((grab) => grab.area!.width < 500 && grab.area!.height < 100)).toBe(true);
    expect(told.length).toBeGreaterThan(5);

    const shopping = fakeGame();
    shopping.screen.shop = 'mine';
    shopping.watcher.on('messages', () => {});
    await shopping.run(20, FAST);
    expect(shopping.grabs.filter((grab) => grab.area !== null).length).toBeLessThanOrEqual(1);
    stop();
  });

  it('looks at the quick slots, next to the EXP label, about 5 times a second', async () => {
    const game = fakeGame();
    const told: Facts['quickSlots'][] = [];
    game.watcher.on('quickSlots', (fact) => void told.push(fact));
    await game.run(10, SLOW_PACE);
    const parts = game.grabs.filter((grab) => grab.area !== null);
    expect(parts.length).toBeGreaterThan(5);
    expect(parts[0].area).toEqual({ x: 227, y: 525, width: 140, height: 136 });
    expect(told.length).toBeGreaterThan(5);

    const shopping = fakeGame();
    shopping.screen.shop = 'mine';
    shopping.watcher.on('quickSlots', () => {});
    await shopping.run(20, FAST);
    expect(shopping.grabs.filter((grab) => grab.area !== null).length).toBeLessThanOrEqual(1);
  });

  it('reads the EXP line once a second while the scan looks fast', async () => {
    const game = fakeGame();
    game.screen.shop = 'theirs';
    const { exp } = await game.run(140, FAST);
    const seconds = game.time() / 1000;
    expect(exp.length).toBeGreaterThanOrEqual(Math.floor(seconds) - 1);
    expect(exp.length).toBeLessThanOrEqual(Math.ceil(seconds) + 1);
    expect(exp[0].reading).toEqual({ exp: 1638, percent: 2.24 });
  });
});
