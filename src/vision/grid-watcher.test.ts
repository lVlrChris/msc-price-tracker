import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Point } from '../../shared/types';
import {
  createGridWatcher,
  NO_WINDOWS,
  windowChanges,
  type GridWatcherIo,
  type OpenWindows,
} from './grid-watcher';
import { anchorOffset, type WindowKind } from './inventory-window';

const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'inventory');
// A decoded PNG has everything the watcher reads from an ImageData.
const frameOf = (name: string) =>
  PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`))) as unknown as ImageData;

const USE = frameOf('inventory-use');
const ETC = frameOf('inventory-etc');

// A game where the windows are at the fixtures' origin, or missing.
function fakeGame(shown: Partial<Record<WindowKind, boolean>>) {
  const calls: { kind: WindowKind; near: Point | null; wholeFrame: boolean }[] = [];
  const state = { shown, time: 1000 };
  const io: GridWatcherIo = {
    async findAnchor(kind, _frame, near, wholeFrame) {
      calls.push({ kind, near, wholeFrame });
      return state.shown[kind] && (near || wholeFrame) ? anchorOffset(kind) : null;
    },
    now: () => state.time,
  };
  return { io, calls, state };
}

function watch(game: ReturnType<typeof fakeGame>) {
  const changes: OpenWindows[] = [];
  const watcher = createGridWatcher((windows) => changes.push(windows), game.io);
  return { watcher, changes };
}

describe('createGridWatcher', () => {
  it('reports an open window and its tab', async () => {
    const game = fakeGame({ inventory: true });
    const { watcher, changes } = watch(game);
    await watcher.look(USE, false);
    expect(changes).toEqual([{ inventory: { at: { x: 0, y: 0 }, tab: 'Use' }, storage: null }]);
  });

  it('reports a change of tab, and nothing when nothing changed', async () => {
    const game = fakeGame({ inventory: true });
    const { watcher, changes } = watch(game);
    await watcher.look(USE, false);
    game.state.time += 500;
    await watcher.look(USE, false);
    game.state.time += 500;
    await watcher.look(ETC, false);
    expect(changes.map((windows) => windows.inventory?.tab)).toEqual(['Use', 'Etc']);
  });

  // The reader relies on this: only a frame looked at has a tab and position that belong to it.
  it('says whether it looked at this frame', async () => {
    const game = fakeGame({ inventory: true });
    const { watcher } = watch(game);
    expect(await watcher.look(USE, false)).toBe(true);
    game.state.time += 100;
    expect(await watcher.look(ETC, false)).toBe(false);
    game.state.time += 400;
    expect(await watcher.look(ETC, false)).toBe(true);
    expect(watcher.current().inventory?.tab).toBe('Etc');
  });

  it('looks at most every 500 ms', async () => {
    const game = fakeGame({ inventory: true });
    const { watcher } = watch(game);
    await watcher.look(USE, false);
    const before = game.calls.length;
    game.state.time += 100;
    await watcher.look(ETC, false);
    expect(game.calls).toHaveLength(before);
  });

  it('searches the whole frame only every 5 s for a window that is not open', async () => {
    const game = fakeGame({});
    const { watcher } = watch(game);
    for (let i = 0; i < 12; i++) {
      await watcher.look(USE, false);
      game.state.time += 500;
    }
    const searches = game.calls.filter((call) => call.kind === 'storage' && call.wholeFrame);
    expect(searches).toHaveLength(2);
  });

  it('never searches the whole frame while a shop is open', async () => {
    const game = fakeGame({ inventory: true });
    const { watcher, changes } = watch(game);
    await watcher.look(USE, true);
    expect(game.calls.some((call) => call.wholeFrame)).toBe(false);
    expect(changes).toEqual([]);
  });

  it('looks near the last spot once it knows where a window is', async () => {
    const game = fakeGame({ inventory: true });
    const { watcher } = watch(game);
    await watcher.look(USE, false);
    game.state.time += 500;
    await watcher.look(USE, false);
    expect(game.calls.filter((call) => call.kind === 'inventory').at(-1)).toMatchObject({
      near: anchorOffset('inventory'),
      wholeFrame: false,
    });
  });

  it('keeps a window through one missed look, and closes it after two', async () => {
    const game = fakeGame({ inventory: true });
    const { watcher, changes } = watch(game);
    await watcher.look(USE, false);
    game.state.shown = {};
    game.state.time += 500;
    await watcher.look(USE, false);
    expect(watcher.current().inventory).toMatchObject({ tab: 'Use', missed: true });
    game.state.time += 500;
    await watcher.look(USE, false);
    expect(watcher.current().inventory).toBeNull();
    expect(changes).toHaveLength(2);
  });

  it('forgets a miss once the window is found again, without reporting a change', async () => {
    const game = fakeGame({ inventory: true });
    const { watcher, changes } = watch(game);
    await watcher.look(USE, false);
    game.state.shown = {};
    game.state.time += 500;
    await watcher.look(USE, false);
    game.state.shown = { inventory: true };
    game.state.time += 500;
    await watcher.look(USE, false);
    expect(watcher.current().inventory?.missed).toBeUndefined();
    expect(changes).toHaveLength(1);
  });
});

describe('windowChanges', () => {
  const at = { x: 10, y: 20 };
  const inventory = (tab: 'Use' | 'Etc' | null, position = at): OpenWindows => ({
    inventory: { at: position, tab },
    storage: null,
  });

  it('says when a window opens and closes', () => {
    expect(windowChanges(NO_WINDOWS, inventory('Use'))).toEqual(['Inventory open: Use']);
    expect(windowChanges(inventory('Use'), NO_WINDOWS)).toEqual(['Inventory closed']);
  });

  it('leaves the tab out of the line when none is known', () => {
    expect(windowChanges(NO_WINDOWS, inventory(null))).toEqual(['Inventory open']);
  });

  it('says when the tab changes', () => {
    expect(windowChanges(inventory('Use'), inventory('Etc'))).toEqual(['Inventory: Etc']);
  });

  it('says nothing about a window being moved, or a tab on its way in', () => {
    expect(windowChanges(inventory('Use'), inventory('Use', { x: 50, y: 50 }))).toEqual([]);
    expect(windowChanges(inventory('Use'), inventory(null))).toEqual([]);
  });
});
