import type { GameFocusConfig } from '../../shared/types.js';
import type { WindowLocator } from './window-locator.js';

// Brings the scan panel up when you switch to the game, without taking the game's focus
// (Settings → Scanning → "When the game comes to the front"). Read-only like the overlay:
// it only asks Windows which window is in front, and never touches the game window.

// How often to look which window is in front. The panel shows up within about this long.
const POLL_MS = 300;

export type FocusAction = 'raise' | 'open' | null;

// What to do when the game has just come to the front: bring an open panel up, open a
// closed one (only when a scan could start: game picked, calibrated, not in setup), or nothing.
export function focusAction(config: GameFocusConfig, panelOpen: boolean): FocusAction {
  if (config.mode === 'off') return null;
  if (panelOpen) return 'raise';
  return config.mode === 'open' && config.canStartScan ? 'open' : null;
}

// Is the answer from the locator the game? The game is known by its title, the way the
// scan finds it again (src/game/scan-settings.ts).
export function isGame(title: string | null, config: GameFocusConfig): boolean {
  return title !== null && config.windowName !== null && title === config.windowName;
}

export function isGameFocusConfig(value: unknown): value is GameFocusConfig {
  if (typeof value !== 'object' || value === null) return false;
  const { mode, windowName, canStartScan } = value as Record<string, unknown>;
  return (
    (mode === 'off' || mode === 'raise' || mode === 'open') &&
    (windowName === null || (typeof windowName === 'string' && windowName.length <= 500)) &&
    typeof canStartScan === 'boolean'
  );
}

type Options = {
  locator: WindowLocator;
  panelOpen: () => boolean;
  raisePanel: () => void;
  openPanel: () => void;
};

export class GameFocus {
  // Off until the main window says otherwise: it holds the settings (localStorage).
  private config: GameFocusConfig = { mode: 'off', windowName: null, canStartScan: false };
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private failed = false;
  // Whether the game was in front at the last look. Acting only when this turns true means
  // the panel comes up once per switch to the game, not every poll while you play: minimise
  // it and it stays minimised until you leave the game and come back.
  private gameWasInFront = false;
  // Counts panel closes, so an answer asked for before one is ignored (see poll).
  private closes = 0;

  constructor(private readonly options: Options) {}

  configure(config: GameFocusConfig): void {
    this.config = config;
    const watching = config.mode !== 'off' && config.windowName !== null;
    if (watching) this.timer ??= setInterval(() => void this.poll(), POLL_MS);
    else this.stop();
  }

  // The panel just closed (End, or its ✕). The game is often the next window in front then,
  // and that mustn't count as switching to it, or "open" would reopen the panel at once.
  panelClosed(): void {
    this.gameWasInFront = true;
    this.closes++;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.gameWasInFront = false;
  }

  private async poll(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const closes = this.closes;
      const front = await this.options.locator.foreground();
      // The panel closed while asking: the answer is from before, when the panel was in front.
      if (this.closes !== closes) return;
      const inFront = isGame(front?.title ?? null, this.config);
      const switched = inFront && !this.gameWasInFront;
      this.gameWasInFront = inFront;
      if (!switched || !this.timer) return; // stopped while asking: do nothing
      const action = focusAction(this.config, this.options.panelOpen());
      if (action === 'raise') this.options.raisePanel();
      if (action === 'open') this.options.openPanel();
    } catch (error) {
      if (!this.failed) console.error('Could not tell which window is in front:', error);
      this.failed = true;
    } finally {
      this.busy = false;
    }
  }
}
