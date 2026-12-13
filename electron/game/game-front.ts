import { handleFromSourceId, type ForegroundWindow } from './window-locator.js';

// Whether the game the scan is capturing is the window in front, so the scan panel can capture
// it slowly while you're in another window (src/game/capture.ts says why that matters). Read-only like
// the overlay: it only asks Windows which window is in front.

// How often to look. Back in the game, the scan is at full speed again within about this long.
const POLL_MS = 300;

// Is the window in front the game? null when the helper couldn't say.
export function gameInFront(front: ForegroundWindow | null, game: string): boolean | null {
  return front === null ? null : front.handle === game;
}

type Options = {
  // The window locator's foreground question (shared with the overlay, the dock and game-focus).
  foreground: () => Promise<ForegroundWindow | null>;
  // Called with the first answer for a game, then only when it changes.
  onChange: (inFront: boolean) => void;
};

export class GameFront {
  private game: string | null = null; // the game window's handle (HWND)
  private last: boolean | null = null; // the answer last reported for this game
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private failed = false;

  constructor(private readonly options: Options) {}

  // The capture source the scan is reading, or null when it has none (lost, or the panel closed).
  setGame(sourceId: string | null): void {
    this.game = sourceId === null ? null : handleFromSourceId(sourceId);
    this.last = null; // a new capture starts at full speed: tell it again
    if (this.game === null) {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    this.timer ??= setInterval(() => void this.poll(), POLL_MS);
    void this.poll();
  }

  private async poll(): Promise<void> {
    const game = this.game;
    if (game === null || this.busy) return;
    this.busy = true;
    try {
      const inFront = gameInFront(await this.options.foreground(), game);
      // A different game, or none, since asking: that answer is about the old one.
      if (inFront === null || this.game !== game || inFront === this.last) return;
      this.last = inFront;
      this.options.onChange(inFront);
    } catch (error) {
      if (!this.failed) console.error('Could not tell whether the game is in front:', error);
      this.failed = true;
    } finally {
      this.busy = false;
    }
  }
}
