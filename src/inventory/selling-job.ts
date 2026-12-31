import { hoverLine, type HoverState } from '../vision/hover-line';
import type { LogTone } from '../scan/shop-reader';
import type { ShopFact } from '../game/screen-watcher';

// Selling (docs/selling-plan.md): your own shop is open, so the panel shows the item you last
// hovered in your inventory or storage and what it sells for, instead of a shop to read. It's
// told whose shop the screen watcher sees, and what the grid reader makes of each slot tooltip.

export type SellingUi = {
  setSelling: (on: boolean) => void; // your own shop is open
  setHover: (hover: HoverState) => void; // a slot's tooltip, in your inventory or storage
  addLog: (text: string, tone?: LogTone) => void;
};

export type SellingJob = {
  onShop: (fact: ShopFact) => void;
  // A look at a slot's tooltip. True when it's a miss worth a test frame: a tooltip seen but not
  // told. Selling or not: hovering a scroll to name it can fail just as well.
  hover: (hover: HoverState) => boolean;
};

export function createSellingJob(ui: SellingUi): SellingJob {
  let selling = false;
  // A tooltip seen but not told, while selling: logged once until the next good read or none.
  let lastMiss: string | null = null;

  return {
    onShop({ sighting }) {
      const mine = sighting.whose === 'mine';
      if (selling === mine) return;
      ui.addLog(mine ? 'Your shop: selling' : 'Your shop closed');
      ui.setSelling(mine);
      selling = mine;
    },
    hover(hover) {
      ui.setHover(hover);
      const { text, miss } = hoverLine(hover);
      if (!miss) {
        lastMiss = null;
        return false;
      }
      if (selling) {
        if (text !== lastMiss) ui.addLog(text, 'warn');
        lastMiss = text;
      }
      return true;
    },
  };
}
