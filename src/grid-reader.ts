import type { GridRead, GridResult, Region } from '../shared/types';
import type { OpenWindows } from './grid-watcher';
import { cropPixels, samePixels, toRgbaImage } from './image';
import { gridsToRead, type Grid } from './inventory-window';
import { findSlotTooltip, hoveredSlots, type SlotTooltip } from './slot-tooltip';

// Reads the grids that are open, in the background: a read can take seconds the first time, and
// the scan shouldn't wait for it. So only one runs at a time, and a look while one is running is
// skipped. Reading is extra: an unchanged grid costs a comparison of its pixels, nothing more.

const COLUMNS = 5;
const CROP_LEFT = 2; // a number starts just left of its slot, see electron/grid-reading.ts
const CROP_WIDTH = 182;
const CROP_HEIGHT = 204;

export type GridReaderIo = { read: (read: GridRead) => Promise<GridResult> };

const GAME: GridReaderIo = { read: (read) => window.shellApi.readGrid(read) };

export type GridReader = { look: (frame: ImageData, windows: OpenWindows) => void };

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

function tooltipFor(frame: ImageData, grid: Grid, tooltip: SlotTooltip): GridRead['tooltip'] {
  const slots = hoveredSlots(tooltip, grid.kind, grid.at).map(
    ({ row, col }) => row * COLUMNS + col,
  );
  if (slots.length === 0) return null;
  const { title } = tooltip;
  const fits = title.x + title.width <= frame.width && title.y + title.height <= frame.height;
  return fits ? { title: toRgbaImage(cropPixels(frame, title)), slots } : null;
}

// `onResult` also gets the frame the grid was read from (by then the scan has moved on to others),
// and whether it's the last grid read from that frame.
export function createGridReader(
  onResult: (grid: Grid, result: GridResult, frame: ImageData, last: boolean) => void,
  onError: (err: unknown) => void,
  io: GridReaderIo = GAME,
): GridReader {
  let busy = false;
  // Each grid's pixels when it was last sent, and which slots were left out then.
  const lastSent = new Map<string, { pixels: ImageData; slots: string }>();
  // Whether storage was last seen scrolled to the top. A tooltip can cover the scrollbar, so while
  // one is open this says what the frame can't.
  let storageAtTop = false;

  const reads = (frame: ImageData, windows: OpenWindows) =>
    gridsToRead(frame, windows).flatMap((grid) => {
      const region = cropRegion(frame, grid);
      if (!region || grid.slots.length === 0) return [];
      const pixels = cropPixels(frame, region);
      // A tooltip lies over slots, so none are read: it only says what the hovered one is.
      const box = findSlotTooltip(frame, grid.tooltipArea);
      if (grid.owner === 'storage') {
        if (!box) storageAtTop = !grid.handleAway;
        if (!storageAtTop) return [];
      }
      const tooltip = box && tooltipFor(frame, grid, box);
      if (box && !tooltip) return [];
      const toRead = box ? [] : grid.slots;
      const slots = toRead.join();
      const before = lastSent.get(grid.id);
      if (before && before.slots === slots && samePixels(before.pixels, pixels)) return [];
      return [{ grid, pixels, slots, toRead, tooltip }];
    });

  return {
    look(frame, windows) {
      if (busy) return;
      const changed = reads(frame, windows);
      if (changed.length === 0) return;
      busy = true;
      const jobs = changed.map(({ grid, pixels, slots, toRead, tooltip }) => ({
        grid,
        pixels,
        slots,
        read: {
          owner: grid.owner,
          tab: grid.tab,
          image: toRgbaImage(pixels),
          slots: toRead,
          storageNumbers: grid.storageNumbers,
          tooltip,
        },
      }));
      void (async () => {
        try {
          for (const [index, { grid, pixels, slots, read }] of jobs.entries()) {
            const result = await io.read(read);
            lastSent.set(grid.id, { pixels, slots });
            onResult(grid, result, frame, index === jobs.length - 1);
          }
        } catch (err) {
          onError(err);
        } finally {
          busy = false;
        }
      })();
    },
  };
}
