import type { FrameMoment, FrameReadings } from '../../shared/types';
import { loadCursors } from './game-cursor';
import { createGridReader } from './grid-reader';
import { NO_WINDOWS, windowChanges, type OpenWindows } from './grid-watcher';
import type { HoverState } from './hover-line';
import type { Facts } from '../game/screen-watcher';
import { errorText, type LogTone } from '../scan/shop-reader';
import type { TestFrames } from '../game/test-frames';

// The grid reader job: your inventory and storage, read whenever the screen watcher says which of
// them are open, in either view of the game panel. Reading runs in the background
// (src/vision/grid-reader.ts); what it finds goes to main. While the scan shows, it attaches: what's read
// goes to its log, each slot tooltip to selling, and the frames to its test frames.

// What the scan lends the job while it's on screen.
export type GridView = {
  addLog: (text: string, tone?: LogTone) => void;
  // A slot's tooltip as the reader saw it; true when it's a miss worth keeping a frame of.
  hover: (hover: HoverState) => boolean;
  frames: () => TestFrames | null;
};

export type GridJob = {
  onWindows: (fact: Facts['windows']) => void;
  failed: (err: unknown) => void; // looking at the windows failed
  // What was open in a frame, and the grids read there, for a kept test frame.
  describe: (pixels: ImageData) => { windows: OpenWindows; grids: FrameReadings['grids'] };
  // The scan comes on screen; returns the way to let go. Until then, and after, what's read is
  // said in `log`, and tooltips go nowhere.
  attach: (view: GridView) => () => void;
};

// `log`: where what's read is said while the scan isn't on screen (training's log).
export function createGridJob(log: (text: string, tone?: LogTone) => void): GridJob {
  const away: GridView = { addLog: log, hover: () => false, frames: () => null };
  let view = away;
  const addLog = (text: string, tone?: LogTone) => view.addLog(text, tone);
  const hover = (seen: HoverState) => view.hover(seen);
  const frames = () => view.frames();
  let current: OpenWindows = NO_WINDOWS;
  // Each grid as last read, by its id. Its moment waits for that read: a frame kept as a window
  // opens would come without what's in its slots.
  const gridsRead = new Map<string, FrameReadings['grids'][number]>();
  const gridsToKeep = new Set<'inventory' | 'storage'>(); // opened or switched tab, not read yet
  let jobRead = new Set<'inventory' | 'storage'>(); // what the grid read under way has read so far
  let jobNamed: string | null = null;
  let jobScrolled = false; // the grid read under way found a grid scrolled since its last read
  let jobMissed = false; // the grid read under way couldn't tell a tooltip
  const firstSlotRead = new Map<string, number>(); // each grid's first slot, as last read
  // What was open in each frame the grids were read from, and when it was grabbed: by the time a
  // read ends, you may have switched tab or closed the window.
  const windowsIn = new WeakMap<ImageData, OpenWindows>();
  const capturedAt = new WeakMap<ImageData, Date>();
  // Your inventory is extra: failing to read it mustn't stop the scan.
  let gridsFailed = false;

  const failed = (err: unknown) => {
    if (!gridsFailed) addLog(`Couldn't read the inventory: ${errorText(err)}`, 'warn');
    gridsFailed = true;
    jobRead = new Set(); // a read that failed partway leaves nothing to keep
    jobNamed = null;
    jobScrolled = false;
    jobMissed = false;
  };

  const reader = createGridReader((grid, result, frame, last) => {
    const { changed, named, slots, hover: seen, unplaced } = result;
    gridsFailed = false;
    if (seen && hover(seen)) jobMissed = true;
    if (unplaced) jobMissed = true;
    if (changed > 0) addLog(`${grid.tab}: ${changed} ${changed === 1 ? 'slot' : 'slots'} read`);
    if (named) addLog(`Tooltip: ${named}`);
    const { kind, owner, tab, at, firstSlot } = grid;
    if (slots.length > 0) {
      gridsRead.set(grid.id, { kind, owner, tab, at, firstSlot, slots });
      jobRead.add(kind);
    }
    jobNamed ??= named;
    const lastFirst = firstSlotRead.get(grid.id);
    if (lastFirst !== undefined && lastFirst !== firstSlot) jobScrolled = true;
    firstSlotRead.set(grid.id, firstSlot);
    if (!last) return; // storage's two grids are read one after the other: keep both
    const seenMoments: FrameMoment[] = [...jobRead].filter((read) => gridsToKeep.delete(read));
    if (jobScrolled) seenMoments.push('inventory-scroll');
    jobScrolled = false;
    if (jobNamed) seenMoments.push('slot-tooltip');
    if (jobMissed) seenMoments.push('slot-missed');
    jobMissed = false;
    frames()?.offer(frame, capturedAt.get(frame) ?? new Date(), seenMoments, jobNamed);
    jobRead = new Set();
    jobNamed = null;
  }, failed);
  loadCursors().catch(failed);

  return {
    onWindows({ windows, before, frame }) {
      if (before) {
        for (const line of windowChanges(before, windows)) addLog(line);
        for (const kind of ['inventory', 'storage'] as const) {
          const open = windows[kind];
          if (open && (!before[kind] || before[kind].tab !== open.tab)) gridsToKeep.add(kind);
        }
      }
      current = windows;
      const { pixels } = frame;
      windowsIn.set(pixels, windows);
      capturedAt.set(pixels, frame.capturedAt);
      const tooltip = reader.look(pixels, windows);
      // What a read in flight finds comes with its result; this says what this look saw.
      if (!windows.inventory && !windows.storage) hover({ kind: 'no-window' });
      else if (tooltip === 'none') hover({ kind: 'none' });
      else if (tooltip === 'unplaced' && hover({ kind: 'unplaced' })) {
        frames()?.moment('slot-missed');
      }
    },
    failed,
    describe(pixels) {
      const windows = windowsIn.get(pixels) ?? current;
      // Only the tabs open now: a tab read earlier is still remembered.
      const grids = [...gridsRead.values()].filter(({ kind, owner, tab }) => {
        const open = windows[kind];
        return open !== null && (owner === 'storage' || tab === open.tab);
      });
      return { windows, grids };
    },
    attach(next) {
      view = next;
      return () => {
        if (view === next) view = away;
      };
    },
  };
}
