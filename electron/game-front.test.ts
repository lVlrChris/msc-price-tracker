import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameFront, gameInFront } from './game-front.js';
import type { ForegroundWindow } from './window-locator.js';

const GAME = 'window:4721136:0'; // the capture source id; its handle is 4721136
const game: ForegroundWindow = { handle: '4721136', title: 'MapleStory' };
const editor: ForegroundWindow = { handle: '99', title: 'game-front.ts - Visual Studio Code' };

describe('gameInFront', () => {
  it('compares the handle, not the title', () => {
    expect(gameInFront(game, '4721136')).toBe(true);
    expect(gameInFront({ handle: '5', title: 'MapleStory' }, '4721136')).toBe(false);
    expect(gameInFront(null, '4721136')).toBe(null);
  });
});

describe('GameFront', () => {
  let front: ForegroundWindow | null;
  let reported: boolean[];
  let gameFront: GameFront;

  beforeEach(() => {
    vi.useFakeTimers();
    front = game;
    reported = [];
    gameFront = new GameFront({
      foreground: async () => front,
      onChange: (inFront) => reported.push(inFront),
    });
  });
  afterEach(() => {
    gameFront.setGame(null);
    vi.useRealTimers();
  });

  it('reports the first answer, then only changes', async () => {
    gameFront.setGame(GAME);
    await vi.advanceTimersByTimeAsync(1000);
    front = editor;
    await vi.advanceTimersByTimeAsync(1000);
    front = game;
    await vi.advanceTimersByTimeAsync(1000);
    expect(reported).toEqual([true, false, true]);
  });

  it('reports again for a new capture of the game', async () => {
    front = editor;
    gameFront.setGame(GAME);
    await vi.advanceTimersByTimeAsync(1000);
    gameFront.setGame(GAME); // the scan lost the window and found it again
    await vi.advanceTimersByTimeAsync(1000);
    expect(reported).toEqual([false, false]);
  });

  it('stops asking once there is no game', async () => {
    const foreground = vi.fn(async () => front);
    const stopped = new GameFront({ foreground, onChange: () => {} });
    stopped.setGame(GAME);
    await vi.advanceTimersByTimeAsync(1000);
    stopped.setGame(null);
    const asked = foreground.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3000);
    expect(foreground).toHaveBeenCalledTimes(asked);
  });

  it('says nothing while the helper has no answer', async () => {
    front = null;
    gameFront.setGame(GAME);
    await vi.advanceTimersByTimeAsync(1000);
    expect(reported).toEqual([]);
  });
});
