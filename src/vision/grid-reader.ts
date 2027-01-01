import type { GridRead, GridResult, Region } from '../../shared/types';
import type { OpenWindows } from './grid-watcher';
import { cropPixels, samePixels, toRgbaImage } from './image';
import { gridsToRead, slotsToRead, type Grid } from './inventory-window';
import {
  learnScrollRows,
  readScrollbar,
  rowsFrom,
  rowsScrolled,
  SNAP,
  type Handle,
} from './scrollbar';
import { findCursor } from './game-cursor';
import { findSlotTooltip, hoveredSlots, slotsAt, type SlotTooltip } from './slot-tooltip';

// Reads the grids that are open, in the background: a read can take seconds the first time, and
// the scan shouldn't wait for it. So only one runs at a time, and a look while one is running is
// skipped. Reading is extra: an unchanged grid costs a comparison of its pixels, nothing more.
// A scrolled grid is read once it's known how far: from its scrollbar (src/vision/scrollbar.ts), or,
// when the scan starts on a scrolled tab, by main finding what it shows among the stored slots.

const COLUMNS = 5;
const CROP_LEFT = 2; // a number starts just left of its slot, see electron/reading/grid-reading.ts
const CROP_WIDTH = 182;
const CROP_HEIGHT = 204;

export type GridReaderIo = { read: (read: GridRead) => Promise<GridResult> };

const GAME: GridReaderIo = { read: (read) => window.shellApi.readGrid(read) };

// What a look saw of a slot's tooltip, on every look, whether or not anything was sent: 'none',
// 'placed' (what it says comes as the read's `hover`), or 'unplaced': seen, but which slots it
// could be for can't be told (a scrolled grid before its scrollbar was seen, a storage box
// pointing at no slot, or its title running off the frame). A look skipped while a read runs
// says null.
export type TooltipSeen = 'none' | 'placed' | 'unplaced';

export type GridReader = {
  look: (frame: ImageData, windows: OpenWindows) => TooltipSeen | null;
};

function cropRegion(frame: ImageData, grid: Grid): Region | null {
  const region = {
    x: grid.at.x - CROP_LEFT,
    y: grid.at.y,
    width: CROP_WIDTH,
    height: CROP_HEIGHT,
  };
  const inside =
    region.x >= 0 &&
    region.y >= 0 &&
    region.x + region.width <= frame.width &&
    region.y + region.height <= frame.height;
  return inside ? region : null;
}

// The cursor beside the tooltip's top edge, wherever that is. With the inventory and storage both
// open, one's tooltip can lie over the other, and then no slot of the other's is hovered.
const BESIDE = { above: 40, below: 10, left: 20, width: 380 };
function cursorAbove(frame: ImageData, { x, y }: SlotTooltip) {
  return findCursor(frame, {
    x: x - BESIDE.left,
    y: y - BESIDE.above,
    width: BESIDE.width,
    height: BESIDE.above + BESIDE.below,
  });
}

function tooltipFor(frame: ImageData, grid: Grid, tooltip: SlotTooltip): GridRead['tooltip'] {
  // The cursor says which slot it is. Without it in sight, where the box opened has to.
  const cursor = findCursor(frame, grid.tooltipArea) ?? cursorAbove(frame, tooltip);
  const hovered = cursor ? slotsAt(cursor, grid.at) : hoveredSlots(tooltip, grid.kind, grid.at);
  const slots = hovered.map(({ row, col }) => row * COLUMNS + col);
  // Where the box is can point at no slot: the game pushes it in from the window's edge, and over
  // dark icons its left edge is found too far left. In the inventory it's still this grid's
  // tooltip, and main looks for its title among the whole tab. Storage has two grids side by side,
  // so there it could be the other one's.
  if (slots.length === 0 && grid.kind !== 'inventory') return null;
  const { title } = tooltip;
  const fits = title.x + title.width <= frame.width && title.y + title.height <= frame.height;
  return fits ? { title: toRgbaImage(cropPixels(frame, title)), slots } : null;
}

// A grid as it was read: `firstSlot` is the slot at its top-left position, 0 unless scrolled.
export type ReadGrid = Grid & { firstSlot: number };

// A read to send. `firstSlot` is null when main has to find where the grid is.
type ToSend = {
  grid: Grid;
  firstSlot: number | null;
  pixels: ImageData;
  slots: string;
  toRead: number[];
  tooltip: GridRead['tooltip'];
};

// `onResult` also gets the frame the grid was read from (by then the scan has moved on to others),
// and whether it's the last grid read from that frame.
export function createGridReader(
  onResult: (grid: ReadGrid, result: GridResult, frame: ImageData, last: boolean) => void,
  onError: (err: unknown) => void,
  io: GridReaderIo = GAME,
): GridReader {
  let busy = false;
  // Each grid's pixels when it was last sent, and which slots were left out then.
  const lastSent = new Map<string, { pixels: ImageData; slots: string }>();
  // Each grid's first slot as last seen. A tooltip can lie over the scrollbar, and its blue fill
  // looks like a handle, so while one is open the grid is taken to be where it last was. Until
  // its bar has been seen, a tooltip on it names nothing.
  const firstSlots = new Map<string, number>();
  // The last crop with the handle in sight, by grid, to learn from when it moves.
  const lastHandle = new Map<string, Handle & { crop: ImageData }>();
  // How many rows each of your tabs, and storage, has to scroll: by owner and tab, since the
  // inventory and storage show the same tab. Learnt in this scan, from the first step seen.
  const scrollRows = new Map<string, number>();

  // The slot at the grid's top-left in this frame, null when that can't be told, or 'ask' when only
  // what the slots hold can tell.
  function firstSlotOf(frame: ImageData, grid: Grid, crop: ImageData): number | 'ask' | null {
    const state = readScrollbar(frame, grid.windowAt, grid.bar);
    if (state.kind === 'fixed') return 0;
    if (state.kind === 'hidden') return null;
    const handle = { position: state.position, travel: state.travel };
    const key = `${grid.owner} ${grid.tab}`;
    const before = lastHandle.get(grid.id);
    lastHandle.set(grid.id, { ...handle, crop });
    if (before && !scrollRows.has(key)) {
      const rows = learnScrollRows(before, { ...handle, crop });
      if (rows !== null) scrollRows.set(key, rows);
    }
    if (handle.position <= SNAP) return 0;
    const rows = scrollRows.get(key);
    if (rows === undefined) return 'ask';
    const scrolled = rowsScrolled(handle, rows);
    if (scrolled === null) {
      scrollRows.delete(key); // the tab grew or shrank: learn it again
      return null;
    }
    return scrolled * COLUMNS;
  }

  let seen: TooltipSeen = 'none'; // what this look saw of a tooltip
  const reads = (frame: ImageData, windows: OpenWindows) =>
    gridsToRead(windows).flatMap((grid): ToSend[] => {
      const region = cropRegion(frame, grid);
      if (!region || grid.slots.length === 0) return [];
      const pixels = cropPixels(frame, region);
      // A tooltip lies over slots, so none are read: it only says what the hovered one is.
      const box = findSlotTooltip(frame, grid.tooltipArea);
      const firstSlot = box ? firstSlots.get(grid.id) : firstSlotOf(frame, grid, pixels);
      if (firstSlot === undefined || firstSlot === null) {
        if (box) seen = 'unplaced';
        else firstSlots.delete(grid.id);
        return [];
      }
      if (firstSlot === 'ask') {
        firstSlots.delete(grid.id);
        const toRead = slotsToRead(frame, grid);
        const slots = `ask:${toRead.join()}`;
        const before = lastSent.get(grid.id);
        if (before && before.slots === slots && samePixels(before.pixels, pixels)) return [];
        return [{ grid, firstSlot: null, pixels, slots, toRead, tooltip: null }];
      }
      firstSlots.set(grid.id, firstSlot);
      const tooltip = box && tooltipFor(frame, grid, box);
      if (box && !tooltip) {
        seen = 'unplaced';
        return [];
      }
      if (tooltip && seen === 'none') seen = 'placed';
      const toRead = box ? [] : slotsToRead(frame, grid);
      const slots = `${firstSlot}:${toRead.join()}`;
      const before = lastSent.get(grid.id);
      if (before && before.slots === slots && samePixels(before.pixels, pixels)) return [];
      return [{ grid, firstSlot, pixels, slots, toRead, tooltip }];
    });

  return {
    look(frame, windows) {
      if (busy) return null;
      seen = 'none';
      const changed = reads(frame, windows);
      const said = seen; // a read below may run on, but this look is done
      if (changed.length === 0) return said;
      busy = true;
      const jobs = changed.map(({ grid, firstSlot, pixels, slots, toRead, tooltip }) => ({
        grid,
        firstSlot,
        handle: lastHandle.get(grid.id),
        pixels,
        slots,
        read: {
          owner: grid.owner,
          tab: grid.tab,
          image: toRgbaImage(pixels),
          slots: toRead,
          firstSlot,
          storageNumbers: grid.storageNumbers,
          tooltip,
        },
      }));
      void (async () => {
        try {
          const lastRead = jobs.findLastIndex(({ firstSlot }) => firstSlot !== null);
          for (const [index, { grid, firstSlot, handle, pixels, slots, read }] of jobs.entries()) {
            const result = await io.read(read);
            lastSent.set(grid.id, { pixels, slots });
            if (firstSlot !== null) {
              onResult({ ...grid, firstSlot }, result, frame, index === lastRead);
            } else if (handle && result.foundAt !== undefined) {
              // Now its scrollbar can be read, so the next look reads the slots.
              const rows = rowsFrom(handle, result.foundAt / COLUMNS);
              if (rows !== null) scrollRows.set(`${grid.owner} ${grid.tab}`, rows);
            }
          }
        } catch (err) {
          onError(err);
        } finally {
          busy = false;
        }
      })();
      return said;
    },
  };
}
