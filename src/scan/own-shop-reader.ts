import type { Region, ScanSession } from '../../shared/types';
import type { OwnShopInput, ShopStock } from '../../shared/own-shop';
import type { ShopFact, ShopOutcome } from '../game/screen-watcher';
import { SHOP_MARGIN } from '../game/screen-watcher';
import { addLook, NO_STOCK, stockOf, type Stock } from '../inventory/shop-stock';
import { clipRegion, cropPixels, hashPixels, samePixels, toRgbaImage } from '../vision/image';
import { listEnds } from './shop-scrollbar';

// The own shop reader: what your shop has for sale, for the selling view (docs/own-shop-plan.md).
// Each look at it whose list changed goes to main as a visitor's shop does, marked `mine`: the rows
// are read and settled the same way, and nothing is saved.

// The part that matters, relative to the button image: the list with its scrollbar, and a hovered
// row's tooltip beside it. Your character moves in the window above it.
const LIST: Region = { x: -135, y: 93, width: 385, height: 244 };
// After an error, so a lasting one can't flood the log or the game panel.
const ERROR_WAIT_MS = 1000;

export type OwnShopUi = {
  setStock: (stock: ShopStock | null) => void;
  addLog: (text: string, tone?: 'warn' | 'error') => void;
};

export type OwnShopReader = {
  read: (fact: ShopFact) => Promise<ShopOutcome>;
  closed: () => void; // its window is gone, and what was read of it with it
};

export function createOwnShopReader({
  ui,
  session,
}: {
  ui: OwnShopUi;
  session: ScanSession;
}): OwnShopReader {
  let stock: Stock = NO_STOCK;
  let previous: ImageData | null = null; // the list when it was last read
  let open = false; // main has been told of it since it opened
  const said = new Set<string>(); // each problem once while the shop is open

  const say = (text: string) => {
    if (!said.has(text)) ui.addLog(text, 'warn');
    said.add(text);
  };

  return {
    async read({ sighting, frame }) {
      const { pixels } = frame;
      const { region, layoutOrigin } = sighting.match;
      const list = clipRegion(
        { ...LIST, x: layoutOrigin.x + LIST.x, y: layoutOrigin.y + LIST.y },
        pixels.width,
        pixels.height,
      );
      const readRegion = clipRegion(
        { ...region, width: region.width + SHOP_MARGIN, height: region.height + SHOP_MARGIN },
        pixels.width,
        pixels.height,
      );
      if (!list || !readRegion) return;
      const now = cropPixels(pixels, list);
      if (previous && samePixels(now, previous)) return;
      previous = now;
      const input: OwnShopInput = {
        sessionId: session.id,
        capturedAt: frame.capturedAt,
        imageHash: await hashPixels(now),
        stillOpen: open,
        mapId: null, // where it stands is saved with a visit, and this is none
        mapNameRaw: null,
        channel: null,
        mine: true,
      };
      const origin = { x: layoutOrigin.x - readRegion.x, y: layoutOrigin.y - readRegion.y };
      try {
        const scanned = await window.shellApi.scanShop(
          toRgbaImage(cropPixels(pixels, readRegion)),
          origin,
          input,
        );
        open = true;
        stock = addLook(stock, scanned, listEnds(pixels, layoutOrigin));
        ui.setStock(stockOf(stock));
        for (const warning of scanned.warnings) say(warning);
      } catch (err) {
        previous = null; // the next look tries again
        say(`Couldn't read your shop: ${err instanceof Error ? err.message : String(err)}`);
        return { wait: ERROR_WAIT_MS };
      }
    },
    closed() {
      if (previous === null && !open) return;
      stock = NO_STOCK;
      previous = null;
      open = false;
      said.clear();
      ui.setStock(null);
    },
  };
}
