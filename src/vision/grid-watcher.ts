import type { Point } from '../../shared/types';
import { anchorOffset, openTab, type Tab, type WindowKind } from './inventory-window';
import { findWindowAnchor } from './template-match';

// How often to look at the windows. They only change when you do something.
const LOOK_MS = 500;
// A window that isn't open is searched for this rarely, because that searches the whole frame.
const SEARCH_MS = 5000;
// Missed this many looks in a row counts as closed: something can cover a window for a moment.
const MISSES_TO_CLOSE = 2;

const KINDS: WindowKind[] = ['inventory', 'storage'];

// `missed`: not found in the last look but still taken as open, which it may not be any more. Its
// slots aren't read then: they can be whatever was behind it.
export type OpenWindow = { at: Point; tab: Tab | null; missed?: true };
export type OpenWindows = Record<WindowKind, OpenWindow | null>;

export const NO_WINDOWS: OpenWindows = { inventory: null, storage: null };

// What the watcher needs from outside, passed in so a test can stand in for it.
export type GridWatcherIo = {
  findAnchor: (
    kind: WindowKind,
    frame: ImageData,
    near: Point | null,
    wholeFrame: boolean,
  ) => Promise<Point | null>;
  now: () => number;
};

export type GridWatcher = {
  current: () => OpenWindows;
  // Whether it really looked at this frame, so `current()` describes it. Most frames it doesn't.
  look: (frame: ImageData, shopOpen: boolean) => Promise<boolean>;
};

const GAME: GridWatcherIo = { findAnchor: findWindowAnchor, now: Date.now };

const sameWindow = (a: OpenWindow | null, b: OpenWindow | null) =>
  a?.tab === b?.tab && a?.at.x === b?.at.x && a?.at.y === b?.at.y;

// Follows which of the two windows are open during one scan, and which tab each shows, reporting
// each change. Only ever watches: you open them and switch tabs yourself.
export function createGridWatcher(
  onChange: (windows: OpenWindows, before: OpenWindows) => void,
  io: GridWatcherIo = GAME,
): GridWatcher {
  let windows = NO_WINDOWS;
  let lastLook = -Infinity;
  const lastSearch: Record<WindowKind, number> = { inventory: -Infinity, storage: -Infinity };
  const misses: Record<WindowKind, number> = { inventory: 0, storage: 0 };
  // Kept after a window closes: it usually opens where it was.
  const anchors: Record<WindowKind, Point | null> = { inventory: null, storage: null };

  const lookFor = async (
    kind: WindowKind,
    frame: ImageData,
    shopOpen: boolean,
    now: number,
  ): Promise<OpenWindow | null> => {
    // A shop being read has the scan's time: no whole-frame searches then.
    const search = !shopOpen && now - lastSearch[kind] >= SEARCH_MS;
    if (search) lastSearch[kind] = now;
    const anchor = await io.findAnchor(kind, frame, anchors[kind], search);

    if (!anchor) {
      misses[kind]++;
      const open = windows[kind];
      return misses[kind] >= MISSES_TO_CLOSE || !open ? null : { ...open, missed: true };
    }
    misses[kind] = 0;
    anchors[kind] = anchor;
    const offset = anchorOffset(kind);
    const at = { x: anchor.x - offset.x, y: anchor.y - offset.y };
    return { at, tab: openTab(frame, kind, at) };
  };

  return {
    current: () => windows,

    async look(frame, shopOpen) {
      const now = io.now();
      if (now - lastLook < LOOK_MS) return false;
      lastLook = now;

      const next: OpenWindows = { ...windows };
      for (const kind of KINDS) next[kind] = await lookFor(kind, frame, shopOpen, now);
      const before = windows;
      windows = next; // even unchanged: whether each was missed is this look's
      if (!KINDS.every((kind) => sameWindow(next[kind], before[kind]))) onChange(next, before);
      return true;
    },
  };
}

const NAMES: Record<WindowKind, string> = { inventory: 'Inventory', storage: 'Storage' };

// What changed, as lines for the scan's log. Moving a window isn't worth a line.
export function windowChanges(before: OpenWindows, windows: OpenWindows): string[] {
  return KINDS.flatMap((kind) => {
    const was = before[kind];
    const now = windows[kind];
    if (!was && !now) return [];
    if (!now) return [`${NAMES[kind]} closed`];
    if (!was) return [`${NAMES[kind]} open${now.tab ? `: ${now.tab}` : ''}`];
    return was.tab !== now.tab && now.tab ? [`${NAMES[kind]}: ${now.tab}`] : [];
  });
}
