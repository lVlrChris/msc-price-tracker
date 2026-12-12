import { screen, type BrowserWindow, type Rectangle } from 'electron';
import { handleOf } from './overlay.js';
import { handleFromSourceId, type WindowLocator } from '../game/window-locator.js';

// Attaching the scan panel to the side of the game window: while it's on, the panel sits flush
// against the game's left or right edge, as tall as the game, and follows it when it moves.
// Read-only like the overlay: it asks Windows where the game is and only ever moves the panel.

// How often to look where the game is. A moved game has its panel back within about this long.
const FOLLOW_MS = 250;
// Don't move the panel while you resize it, or the two fight over its edges.
const RESIZE_PAUSE_MS = 600;
// Windows 10 gives a window an invisible resize border, about 7px at 100% scaling. More than
// this means the panel was measured mid-change, so it isn't trusted.
const MAX_EDGE = 24;

export type Side = 'left' | 'right';

// How far a window's visible frame sits inside its bounds, on each side.
export type Edges = { left: number; top: number; right: number; bottom: number };

const NO_EDGES: Edges = { left: 0, top: 0, right: 0, bottom: 0 };

// The side the panel goes on when you attach it: the side of the game it's already on.
export function sideOf(panel: Rectangle, game: Rectangle): Side {
  return panel.x + panel.width / 2 < game.x + game.width / 2 ? 'left' : 'right';
}

// Where the panel's visible frame goes beside the game's: against the chosen side if it fits on
// the game's screen, else against the other side, else (a maximised game) at the screen's edge
// over the game. As tall as the game, but never shorter than minHeight or taller than the screen.
export function dockedFrame(
  game: Rectangle,
  width: number,
  side: Side,
  area: Rectangle,
  minHeight: number,
): Rectangle {
  const height = Math.min(Math.max(game.height, minHeight), area.height);
  const y = Math.min(Math.max(game.y, area.y), area.y + area.height - height);
  const atRight = game.x + game.width;
  const atLeft = game.x - width;
  const fitsRight = atRight + width <= area.x + area.width;
  const fitsLeft = atLeft >= area.x;
  const x =
    side === 'right'
      ? fitsRight
        ? atRight
        : fitsLeft
          ? atLeft
          : area.x + area.width - width
      : fitsLeft
        ? atLeft
        : fitsRight
          ? atRight
          : area.x;
  return { x, y, width, height };
}

// The invisible border between a window's bounds and its visible frame, or none if the
// measurement doesn't look like one.
export function edgesOf(bounds: Rectangle, frame: Rectangle): Edges {
  const edges = {
    left: frame.x - bounds.x,
    top: frame.y - bounds.y,
    right: bounds.x + bounds.width - (frame.x + frame.width),
    bottom: bounds.y + bounds.height - (frame.y + frame.height),
  };
  const plausible = Object.values(edges).every((edge) => edge >= 0 && edge <= MAX_EDGE);
  return plausible ? edges : NO_EDGES;
}

export function withEdges(frame: Rectangle, edges: Edges): Rectangle {
  return {
    x: frame.x - edges.left,
    y: frame.y - edges.top,
    width: frame.width + edges.left + edges.right,
    height: frame.height + edges.top + edges.bottom,
  };
}

function withoutEdges(bounds: Rectangle, edges: Edges): Rectangle {
  return {
    x: bounds.x + edges.left,
    y: bounds.y + edges.top,
    width: bounds.width - edges.left - edges.right,
    height: bounds.height - edges.top - edges.bottom,
  };
}

function sameRect(a: Rectangle, b: Rectangle): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

type Options = {
  // Shared with the overlay and game-focus.ts: one PowerShell helper for all three.
  locator: WindowLocator;
  panel: () => BrowserWindow | null;
  minHeight: number;
  // Whether it was on last time, and saving it for next time (window-bounds.ts).
  load: () => boolean;
  save: (docked: boolean) => void;
  // Dragging the panel away switched it off: the panel's button has to show that.
  onDetached: () => void;
};

export class PanelDock {
  private docked: boolean;
  private game: string | null = null; // the game window's handle (HWND), once the scan has it
  private side: Side | null = null; // picked at the first placement after attaching
  private edges: Edges | null = null; // the panel's invisible border, measured once per panel
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private pausedUntil = 0;
  private failed = false;

  constructor(private readonly options: Options) {
    this.docked = options.load();
  }

  isDocked(): boolean {
    return this.docked;
  }

  setDocked(docked: boolean): void {
    if (docked === this.docked) return;
    this.docked = docked;
    this.side = null; // attaching again picks the side the panel is on then
    this.options.save(docked);
    this.update();
  }

  // The capture source of the window the scan is reading, or null before it has one.
  setGame(sourceId: string | null): void {
    this.game = sourceId === null ? null : handleFromSourceId(sourceId);
    this.update();
  }

  // A new panel window opened.
  watch(panel: BrowserWindow): void {
    this.edges = null;
    this.side = null;
    // Only a move you make with the mouse (or Win+arrow): setBounds doesn't send this. Dragging
    // the panel away means you want it somewhere else, so it stops following the game.
    panel.on('will-move', () => {
      if (!this.docked) return;
      this.setDocked(false);
      this.options.onDetached();
    });
    panel.on('will-resize', () => {
      this.pausedUntil = Date.now() + RESIZE_PAUSE_MS;
    });
  }

  panelClosed(): void {
    this.game = null;
    this.edges = null;
    this.update();
  }

  private update(): void {
    const following = this.docked && this.game !== null && this.options.panel() !== null;
    if (!following) {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    this.timer ??= setInterval(() => void this.follow(), FOLLOW_MS);
    void this.follow();
  }

  private async follow(): Promise<void> {
    const panel = this.options.panel();
    const game = this.game;
    if (!panel || !game || this.busy || Date.now() < this.pausedUntil) return;
    if (!panel.isVisible() || panel.isMinimized() || panel.isMaximized()) return;
    this.busy = true;
    try {
      const place = await this.options.locator.locate(game);
      if (!place || place.minimized || place.frame.width <= 0) return;
      this.edges ??= await this.measure(panel);
      // Switched off, closed or dragged while asking: leave it where it is.
      if (!this.docked || panel.isDestroyed() || this.game !== game) return;
      if (Date.now() < this.pausedUntil) return;

      const gameFrame = screen.screenToDipRect(null, place.frame);
      const bounds = panel.getBounds();
      const visible = withoutEdges(bounds, this.edges);
      this.side ??= sideOf(visible, gameFrame);
      const area = screen.getDisplayMatching(gameFrame).workArea;
      const frame = dockedFrame(gameFrame, visible.width, this.side, area, this.options.minHeight);
      const next = withEdges(frame, this.edges);
      if (!sameRect(next, bounds)) panel.setBounds(next);
    } catch (error) {
      if (!this.failed) console.error('Could not attach the scan panel to the game:', error);
      this.failed = true;
    } finally {
      this.busy = false;
    }
  }

  // The panel's invisible border, from where Windows says its visible frame is.
  private async measure(panel: BrowserWindow): Promise<Edges> {
    const place = await this.options.locator.locate(handleOf(panel));
    if (!place || panel.isDestroyed()) return NO_EDGES;
    return edgesOf(panel.getBounds(), screen.screenToDipRect(null, place.frame));
  }
}
