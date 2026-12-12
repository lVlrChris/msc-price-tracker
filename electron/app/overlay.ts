import { BrowserWindow, screen } from 'electron';
import type { OverlayMarkKind, OverlayScene, PlacedMark } from '../../shared/types.js';
import { priceLine, ROWS } from '../reading/shop-layout.js';
import {
  handleFromSourceId,
  type WindowLocator,
  type WindowPlace,
} from '../game/window-locator.js';

// The overlay (docs/overlay-plan.md): a transparent, click-through window over the game's
// client area that marks shop rows in place. It never takes the mouse or the keyboard and
// sends nothing to the game. The scan panel sends what to mark, in its capture's pixels;
// this module finds the game window on screen, places the overlay and maps the marks.

// How often to look where the game window is, while there's something to show.
const FOLLOW_MS = 250;
// A capture size counts as the client area's (or the frame's) within this many pixels:
// the capture stream rounds odd sizes to even ones.
const SIZE_SLACK = 2;

const KINDS: OverlayMarkKind[] = ['unsure', 'cheap', 'npc', 'watched', 'target'];

// Is `value` a scene as the scan panel sends it? Checked before using it.
export function isOverlayScene(value: unknown): value is OverlayScene {
  if (typeof value !== 'object' || value === null) return false;
  const { sourceId, captureWidth, captureHeight, layoutOrigin, rows } = value as Record<
    string,
    unknown
  >;
  const origin = layoutOrigin as Record<string, unknown> | null;
  return (
    typeof sourceId === 'string' &&
    handleFromSourceId(sourceId) !== null &&
    Number.isInteger(captureWidth) &&
    Number.isInteger(captureHeight) &&
    typeof origin === 'object' &&
    origin !== null &&
    Number.isInteger(origin.x) &&
    Number.isInteger(origin.y) &&
    Array.isArray(rows) &&
    rows.length <= ROWS.count &&
    rows.every(
      (row) =>
        typeof row === 'object' &&
        row !== null &&
        Number.isInteger(row.slot) &&
        row.slot >= 0 &&
        row.slot < ROWS.count &&
        Array.isArray(row.marks) &&
        row.marks.length <= KINDS.length &&
        row.marks.every((kind: unknown) => KINDS.includes(kind as OverlayMarkKind)),
    )
  );
}

// Where the capture's top-left pixel is, relative to the client area's top-left, in physical
// pixels. The scanner's capture is the client area (measured on a stand-in window); a game
// captured with its frame would match the frame's size instead.
export function captureOffset(
  place: WindowPlace,
  captureWidth: number,
  captureHeight: number,
): { x: number; y: number } {
  const near = (a: number, b: number) => Math.abs(a - b) <= SIZE_SLACK;
  const isFrame =
    !(near(captureWidth, place.client.width) && near(captureHeight, place.client.height)) &&
    near(captureWidth, place.frame.width) &&
    near(captureHeight, place.frame.height);
  return isFrame
    ? { x: place.frame.x - place.client.x, y: place.frame.y - place.client.y }
    : { x: 0, y: 0 };
}

// The scene's rows in the overlay window's own pixels (DIPs): each row's price line, found
// from the layout origin the way OCR finds it. The overlay covers the client area; `scale`
// is DIPs per physical pixel (1 at 100% Windows scaling, 0.8 at 125%).
export function placeMarks(scene: OverlayScene, place: WindowPlace, scale: number): PlacedMark[] {
  const offset = captureOffset(place, scene.captureWidth, scene.captureHeight);
  return scene.rows
    .filter((row) => row.marks.length > 0)
    .map(({ slot, marks }) => {
      const line = priceLine(slot);
      return {
        kinds: marks,
        rect: {
          x: Math.round((offset.x + scene.layoutOrigin.x + line.x) * scale),
          y: Math.round((offset.y + scene.layoutOrigin.y + line.y) * scale),
          width: Math.round(line.width * scale),
          height: Math.round(line.height * scale),
        },
      };
    });
}

// One of this app's windows as the handle (HWND) the window locator takes.
export function handleOf(window: BrowserWindow): string {
  const buffer = window.getNativeWindowHandle();
  return (buffer.length >= 8 ? buffer.readBigUInt64LE() : BigInt(buffer.readUInt32LE())).toString();
}

type OverlayOptions = {
  preload: string;
  load: (window: BrowserWindow) => void;
  // The app's own windows: one of them in front (you clicked the scan panel) keeps the marks.
  ownWindows: () => (BrowserWindow | null)[];
  // Shared with game-focus.ts, so a scan doesn't run a second PowerShell helper.
  locator: WindowLocator;
};

export class Overlay {
  private window: BrowserWindow | null = null;
  private scene: OverlayScene | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private sent = ''; // the marks last sent to the overlay, so unchanged ones aren't resent
  private failed = false;

  constructor(private readonly options: OverlayOptions) {}

  // The scan panel's latest reading, or null when there's nothing to mark.
  setScene(scene: OverlayScene | null): void {
    this.scene = scene;
    if (!scene) {
      this.hide();
      this.stopFollowing();
      return;
    }
    this.timer ??= setInterval(() => void this.follow(), FOLLOW_MS);
    void this.follow();
  }

  // The scan ended: no window. The helper stays: game-focus.ts may still be asking it.
  stop(): void {
    this.scene = null;
    this.stopFollowing();
    this.window?.destroy();
    this.window = null;
    this.sent = '';
  }

  getWindow(): BrowserWindow | null {
    return this.window;
  }

  private stopFollowing(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private hide(): void {
    if (this.window?.isVisible()) this.window.hide();
  }

  private async follow(): Promise<void> {
    const scene = this.scene;
    if (!scene || this.busy) return;
    this.busy = true;
    try {
      const handle = handleFromSourceId(scene.sourceId)!;
      const place = await this.options.locator.locate(handle);
      const own = this.options
        .ownWindows()
        .flatMap((w) => (w && !w.isDestroyed() ? [handleOf(w)] : []));
      if (this.window) own.push(handleOf(this.window));
      // Hidden when the marks would land on something else: the game minimised, gone, or
      // behind another app's window.
      const visible =
        place !== null &&
        !place.minimized &&
        place.client.width > 0 &&
        (place.foreground === handle || own.includes(place.foreground));
      if (!visible || this.scene !== scene) {
        this.hide();
        return;
      }
      const bounds = screen.screenToDipRect(null, place.client);
      const marks = placeMarks(scene, place, bounds.width / place.client.width);
      this.show(bounds, marks);
    } catch (error) {
      if (!this.failed) console.error('The overlay could not find the game window:', error);
      this.failed = true;
      this.hide();
    } finally {
      this.busy = false;
    }
  }

  private show(bounds: Electron.Rectangle, marks: PlacedMark[]): void {
    const window = this.window ?? this.create(bounds);
    const now = window.getBounds();
    if (
      now.x !== bounds.x ||
      now.y !== bounds.y ||
      now.width !== bounds.width ||
      now.height !== bounds.height
    ) {
      window.setBounds(bounds);
    }
    const message = JSON.stringify(marks);
    if (message !== this.sent && !window.webContents.isLoading()) {
      window.webContents.send('overlay:marks', marks);
      this.sent = message;
    }
    if (!window.isVisible()) window.showInactive();
  }

  private create(bounds: Electron.Rectangle): BrowserWindow {
    const window = new BrowserWindow({
      ...bounds,
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      title: 'Overlay · MapleStory Price Tracker',
      webPreferences: {
        preload: this.options.preload,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    // Every click and key goes straight through to the game below.
    window.setIgnoreMouseEvents(true);
    window.setAlwaysOnTop(true, 'floating');
    // Marks sent before the page loaded would be lost: send them again once it has.
    window.webContents.on('did-finish-load', () => {
      this.sent = '';
      void this.follow();
    });
    window.on('closed', () => {
      if (this.window === window) this.window = null;
    });
    this.window = window;
    this.options.load(window);
    return window;
  }
}
