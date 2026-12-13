import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Point, Region, ShopTemplate } from '../../shared/types';
import { cropPixels } from '../vision/image';
import { createShopWatcher, SHOP_GONE_MS, type ShopLook } from './shop-watcher';
import { findShop, findShopNear, MATCH_THRESHOLD } from '../vision/template-match';

// The shop watcher on real frames, with the real template matching: every shop fixture, the
// visitor's (stream frames and exact ones) and your own, where the visitor's anchor scores under
// the threshold.

const ROOT = path.join(import.meta.dirname, '..', '..');
const FIXTURES = path.join(ROOT, 'test', 'fixtures');

// Images are decoded with a canvas in the app; here from the PNG itself. A bundled image's import
// is its path from the project folder in a test, and the calibration's anchor is a data URL.
vi.mock('../vision/image', async (original) => {
  const actual = await original<typeof import('../vision/image')>();
  return {
    ...actual,
    loadImageData: async (url: string) => {
      const bytes = url.startsWith('data:')
        ? Buffer.from(url.split(',')[1], 'base64')
        : fs.readFileSync(path.join(ROOT, url));
      return decode(bytes);
    },
  };
});

// OpenCV.js through Node's require: imported the app's way, its export is a promise Vitest can't
// take apart (as in the production build, see opencv-module.ts). Required, it's the module with a
// `then` of its own, called once it has started. That `then` goes, or resolving with the module
// would wait on it forever.
vi.mock('../vision/opencv', () => {
  const cv = createRequire(import.meta.url)('@techstark/opencv-js');
  const ready = new Promise((resolve) => {
    if (cv.Mat) return resolve(cv);
    const then = cv.then;
    delete cv.then;
    then.call(cv, () => resolve(cv));
  });
  return { loadOpenCv: () => ready };
});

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

function decode(bytes: Buffer): ImageData {
  const png = PNG.sync.read(bytes);
  return {
    width: png.width,
    height: png.height,
    data: new Uint8ClampedArray(png.data),
  } as ImageData;
}

const load = (folder: string, name: string) =>
  decode(fs.readFileSync(path.join(FIXTURES, folder, `${name}.png`)));

type Expected = { origin: Point; shops: Record<string, { origin?: Point; mine?: boolean }> };
const expected: Expected = JSON.parse(
  fs.readFileSync(path.join(FIXTURES, 'shops', 'expected.json'), 'utf8'),
);

// A calibration whose anchor is the visitor's buttons themselves, as a drawn one mostly is.
const buttons = fs.readFileSync(path.join(ROOT, 'src', 'assets', 'shop-buttons.png'));
const TEMPLATE: ShopTemplate = {
  anchor: `data:image/png;base64,${buttons.toString('base64')}`,
  offset: { x: -140, y: -60, width: 530, height: 470 },
  layoutOrigin: { x: 0, y: 0 },
};

// A game window: storage, a real window with buttons of its own but no shop, tiled over the whole
// frame, and the shop's fixture at `at`, if any.
const storage = load('inventory', 'storage-etc');
function gameFrame(shop: ImageData | null, at: Point = { x: 0, y: 0 }): ImageData {
  const frame = new ImageData(1000, 800);
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const from =
        shop && x >= at.x && y >= at.y && x < at.x + shop.width && y < at.y + shop.height
          ? { image: shop, x: x - at.x, y: y - at.y }
          : { image: storage, x: x % storage.width, y: y % storage.height };
      const i = (from.y * from.image.width + from.x) * 4;
      frame.data.set(from.image.data.subarray(i, i + 4), (y * frame.width + x) * 4);
    }
  }
  return frame;
}

// A watcher on a clock of its own, counting the searches of the whole frame.
function watch() {
  let time = 100_000;
  const asked = { near: 0, whole: 0 };
  const shops = createShopWatcher({
    findNear: (frame, template, near) => {
      asked.near++;
      return findShopNear(frame, template, near);
    },
    findBest: (frame, template) => {
      asked.whole++;
      return findShop(frame, template, null);
    },
    now: () => time,
  });
  const later = (ms: number) => (time += ms);
  return { shops, asked, later };
}

const WHOLE: ShopLook = { area: null, wholeEvery: 1000 };
const SHOP_AT: Point = { x: 200, y: 150 };

describe('the shop watcher', () => {
  const fixtures = Object.entries(expected.shops).map(
    ([name, shop]) => [name, shop.origin ?? expected.origin, shop.mine ?? false] as const,
  );

  it.each(fixtures)('tells whose shop %s is, and where', async (name, origin, mine) => {
    const { shops } = watch();
    const sighting = await shops.look(load('shops', name), TEMPLATE, WHOLE);
    expect(sighting?.whose).toBe(mine ? 'mine' : 'theirs');
    expect(sighting?.match.layoutOrigin).toEqual(origin);
    expect(sighting?.open).toBe(true);
  });

  // The visitor's anchor on your own shop's buttons: just under the threshold, which alone would
  // say there's no shop. The labels say it's yours.
  it('counts your own shop whatever its score', async () => {
    const { shops } = watch();
    const sighting = await shops.look(load('shops', 'own-shop-open'), TEMPLATE, WHOLE);
    expect(sighting?.match.score).toBeLessThan(MATCH_THRESHOLD);
    expect(sighting?.match.score).toBeGreaterThan(0.85);
    expect(sighting?.whose).toBe('mine');
  });

  it('finds your shop before you press Open Store', async () => {
    const { shops } = watch();
    const sighting = await shops.look(load('own-shop', 'before-open'), TEMPLATE, WHOLE);
    expect(sighting?.whose).toBe('mine');
  });

  it('sees no shop in a window without one', async () => {
    const { shops } = watch();
    const sighting = await shops.look(gameFrame(null), TEMPLATE, WHOLE);
    expect(sighting?.whose).toBeNull();
    expect(sighting?.match.score).toBeLessThan(MATCH_THRESHOLD);
  });

  it('searches the whole frame now and then, and between only near the last spot', async () => {
    const { shops, asked, later } = watch();
    const open = gameFrame(load('shops', 'clean-calbin'), SHOP_AT);
    const closed = gameFrame(null);
    expect((await shops.look(open, TEMPLATE, WHOLE))?.whose).toBe('theirs');
    expect(shops.anchor()).toEqual({ x: SHOP_AT.x + 140, y: SHOP_AT.y + 60 });

    // Closed: the whole frame at once, since it was someone else's shop and might have moved.
    later(100);
    expect((await shops.look(closed, TEMPLATE, WHOLE))?.whose).toBeNull();
    expect(asked.whole).toBe(2);

    // No shop since: only the last spot, until a second has passed.
    later(100);
    expect(await shops.look(closed, TEMPLATE, WHOLE)).toBeNull();
    later(500);
    expect(await shops.look(closed, TEMPLATE, WHOLE)).toBeNull();
    expect(asked.whole).toBe(2);
    later(400);
    expect(await shops.look(closed, TEMPLATE, WHOLE)).not.toBeNull();
    expect(asked.whole).toBe(3);

    // One opening at the last spot is seen on the next look, without a search of the whole frame.
    later(100);
    const sighting = await shops.look(open, TEMPLATE, WHOLE);
    expect(sighting?.whose).toBe('theirs');
    expect(sighting?.wholeDue).toBe(false);
    expect(asked.whole).toBe(3);
  });

  it('finds a shop that moved at once, by searching the whole frame', async () => {
    const { shops, asked, later } = watch();
    const shop = load('shops', 'seller-niri');
    const origin = expected.shops['seller-niri'].origin ?? expected.origin;
    await shops.look(gameFrame(shop, SHOP_AT), TEMPLATE, WHOLE);
    later(100);
    const moved = { x: SHOP_AT.x + 60, y: SHOP_AT.y + 50 }; // further than the near check reaches
    const sighting = await shops.look(gameFrame(shop, moved), TEMPLATE, WHOLE);
    expect(sighting?.whose).toBe('theirs');
    expect(sighting?.match.layoutOrigin).toEqual({ x: moved.x + origin.x, y: moved.y + origin.y });
    expect(asked.whole).toBe(2);
  });

  // Selling is no other shop: the whole frame keeps its pace, so your own shop costs no searches.
  it("doesn't search the whole frame at once when your own shop closes", async () => {
    const { shops, asked, later } = watch();
    await shops.look(gameFrame(load('shops', 'own-shop-open'), SHOP_AT), TEMPLATE, WHOLE);
    later(100);
    expect(await shops.look(gameFrame(null), TEMPLATE, WHOLE)).toBeNull();
    expect(asked.whole).toBe(1);
  });

  // While a shop is open the scan grabs only its part of the window: positions in it are the
  // part's, and what the watcher keeps is the window's.
  it('checks a part of the window around the last spot, and only there', async () => {
    const { shops, asked, later } = watch();
    const shop = load('shops', 'tooltip-rows-2-5');
    const window = gameFrame(shop, SHOP_AT);
    await shops.look(window, TEMPLATE, WHOLE);
    const area: Region = { x: SHOP_AT.x - 20, y: SHOP_AT.y - 20, width: 650, height: 560 };
    later(100);
    const sighting = await shops.look(cropPixels(window, area), TEMPLATE, {
      area,
      wholeEvery: 1000,
    });
    expect(sighting?.whose).toBe('theirs');
    expect(sighting?.match.layoutOrigin).toEqual({ x: 160, y: 80 }); // in the part
    expect(shops.anchor()).toEqual({ x: SHOP_AT.x + 140, y: SHOP_AT.y + 60 }); // in the window

    // Closed: a part says nothing beyond its shop, so the whole window has to be grabbed.
    later(100);
    const empty = cropPixels(gameFrame(null), area);
    expect(await shops.look(empty, TEMPLATE, { area, wholeEvery: 1000 })).toBeNull();
    expect(asked.whole).toBe(1);
  });

  it('says a shop is open until it has been gone for 2 seconds', async () => {
    const { shops, later } = watch();
    await shops.look(gameFrame(load('shops', 'clean-jjjj'), SHOP_AT), TEMPLATE, WHOLE);
    const closed = gameFrame(null);
    later(SHOP_GONE_MS - 500);
    expect(await shops.look(closed, TEMPLATE, WHOLE)).toMatchObject({ whose: null, open: true });
    later(1000); // the next search of the whole frame
    expect(await shops.look(closed, TEMPLATE, WHOLE)).toMatchObject({ whose: null, open: false });

    // A view that comes up for a shop gives it the same time to be found.
    shops.holdOpen();
    later(1000);
    expect(await shops.look(closed, TEMPLATE, WHOLE)).toMatchObject({ whose: null, open: true });
  });
});
