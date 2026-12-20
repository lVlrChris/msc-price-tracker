import type {
  CaptureSource,
  LookKind,
  Point,
  Region,
  ShopMatch,
  ShopTemplate,
} from '../../shared/types';
import type { CaptureShare, CaptureStream, PixelFrame } from './capture';
import { readExpLine, type ExpReading } from '../training/exp-reading';
import { createMessageReader, messageArea, type MessageLine } from '../training/message-reading';
import {
  createGridWatcher,
  type GridWatcher,
  type GridWatcherIo,
  type OpenWindows,
} from '../vision/grid-watcher';
import { quickSlotArea } from '../vision/quick-slot-grid';
import { isFade, type ChannelList, type Pixels } from '../vision/place-reading';
import type { PlaceWatcher } from '../vision/place-watcher';
import { startLook, type LookTimer } from './scan-timing';
import { findWindow, loadTemplate, loadWindowName } from './scan-settings';
import type { ShopSighting, ShopWatcher } from '../scan/shop-watcher';
import { findExpLabel, shopArea } from '../vision/template-match';

// The game panel's one look at the game (docs/game-panel-architecture.html). It grabs the frames,
// works out what's on screen with the watchers and readers, and tells each job the facts it asked
// for: someone else's shop or yours, a fade, the open inventory windows, the EXP line, the messages
// at the bottom right, the quick slots. The jobs
// (the shop reader, selling, the grid reader, training, the panel's view) never grab or search a
// frame themselves. The game is only ever watched.
//
// Its pace follows the view. While the scan shows, it looks as fast as the game sends frames, and
// while someone else's shop is open it grabs only the shop's part of the window, a whole frame only
// every WHOLE_FRAME_MS: that's what makes the scan quick. Otherwise it looks once a second, which is
// plenty for EXP and for a shop opening.
//
// The messages are gone within a few seconds and tell new from old by how they fade, so they get
// quick looks of their own beside the others, at only their corner of the window. So do the quick
// slots: a potion used and another picked up between two looks would look like nothing happened.

// While a shop is open, how often a look still grabs the whole window: the place, the open windows
// and the EXP line are looked at this often. The other looks grab only the shop's part, a fraction
// of the 8 MB a whole frame is to send here (a grab took 38 ms, 22 of them sending, 2026-11-11).
const WHOLE_FRAME_MS = 500;
// What the shop reader gets is the shop plus this much to its right and below: a hovered row's
// tooltip can open past the shop window's edge. The shop's part of the window has it too.
export const SHOP_MARGIN = 100;
// Areas that failed in a row before asking for them stops: a capture helper built before areas
// existed fails every time.
const AREA_GIVE_UP = 3;
// The game animates all the time; no new frame for this long means it's minimised.
const FROZEN_MS = 10_000;
// How often to look for the game window again after losing it.
const WINDOW_RETRY_MS = 3000;
// The longest to wait for the game's next frame. A minimised game sends none; the frozen check
// notices that.
const FRAME_WAIT_MS = 500;
// Looks a second while another window is in front: nothing in the game changes much while you're
// elsewhere, so the scan needn't spend the work.
const AWAY_FPS = 1;
// After an error, so a lasting one (a shop partly off-screen) can't flood the log.
const ERROR_WAIT_MS = 1000;
// The EXP line changes a few times a minute: once a second says all there is.
const EXP_LOOK_MS = 1000;
// A status bar not where it was is searched for in the whole frame this rarely (~165 ms each).
const LABEL_SEARCH_MS = 5000;
// How often to look at the messages' corner and the quick slots: what the messages' live test
// (test/message-check.mjs) was measured at. About 11 ms each for the messages.
const PART_LOOK_MS = 200;
// How long until the item names are asked for again after that failed.
const NAMES_RETRY_MS = 30_000;

// The two paces. Fast, while the scan shows: with no shop open, the whole window is searched for
// one every second (about 165 ms), and in between every look checks only where the last shop was,
// which takes a millisecond or two. Shops open in the same spot, so that's how most are found (13
// of 14, 2026-11-10). Those looks are 100 ms apart: quick enough to see a fade or a channel you
// select in the list and confirm right away. Slow, otherwise: a look a second, the whole window
// searched for a shop every 3 seconds, so one opened outside the market shows within a few.
const FAST = { look: 100, wholeShopSearch: 1000, fade: 100, frozen: 1000 };
const SLOW = { look: 1000, wholeShopSearch: 3000, fade: 250, frozen: 1000 };

export type Pace = {
  fast: boolean; // the scan shows
  wholeOnly: boolean; // no parts of the window: test frames are whole frames
  measure: boolean; // time each look (Settings → Measure scan speed)
};

export const SLOW_PACE: Pace = { fast: false, wholeOnly: false, measure: false };

export type ScreenStatus =
  | { kind: 'starting' }
  | { kind: 'watching'; source: CaptureSource }
  | { kind: 'lost' } // the game window can't be found or grabbed: looked for every few seconds
  | { kind: 'frozen'; source: CaptureSource }; // no new frame for a while: minimised?

// A look at the game for a shop. `frame` may be the shop's part of the window (frame.area), and
// `sighting` is in its pixels.
export type ShopFact = {
  sighting: ShopSighting;
  frame: PixelFrame;
  window: { width: number; height: number } | null; // the window's size, as last grabbed whole
  source: CaptureSource;
  timer: LookTimer | null;
};

// What a shop job made of a look: its kind, for the timings, and how long it needs before the next
// one (an error, say). Left out, the screen watcher goes by whose shop it is.
export type ShopOutcome = { kind?: LookKind; wait?: number } | void;

export type Facts = {
  status: ScreenStatus;
  fade: { frame: PixelFrame; at: number };
  shop: ShopFact; // each look that found a shop or searched the whole window for one
  // Each time the open windows were looked at, with what they were before when that changed.
  windows: { windows: OpenWindows; before: OpenWindows | null; frame: PixelFrame };
  exp: { reading: ExpReading | null; at: number }; // a look at the EXP line, once a second
  // A look at the messages at the bottom right, newest first. `at`: when the game drew them.
  messages: { lines: MessageLine[]; at: number };
  // A look at the part of the window the quick slots are in (quickSlotArea).
  quickSlots: { area: ImageData; at: number };
  error: {
    source: 'shop' | 'place' | 'windows' | 'exp' | 'messages' | 'quickSlots';
    error: unknown;
  };
  // A look is over, the wait after it included. `lookedAround`: the place was looked at (a whole
  // frame), with the channel list it read, if any.
  looked: {
    frame: PixelFrame;
    kind: LookKind;
    timer: LookTimer | null;
    lookedAround: boolean;
    channelList: ChannelList | null;
  };
};

type Listener<K extends keyof Facts> = (fact: Facts[K]) => unknown;

export type ScreenWatcher = {
  start: () => void;
  stop: () => Promise<void>;
  setPace: (pace: Pace) => void;
  status: () => ScreenStatus;
  // Told each such fact from now on, in the order of subscribing; returns the way to stop. A look
  // waits for its listeners: the next grab comes once a shop's reading is done.
  on: <K extends keyof Facts>(fact: K, listener: Listener<K>) => () => void;
  // Resolves once the shop listeners have finished with the look under way, if any.
  idle: () => Promise<void>;
};

type ReadMessages = (area: Pixels) => MessageLine[];

// What the watcher needs from outside, passed in so a test can stand in for it.
export type ScreenIo = {
  findGame: () => Promise<CaptureSource | null>;
  template: () => ShopTemplate | null;
  setGame: (sourceId: string) => void; // for attaching the panel and the overlay
  onGameInFront: (listener: (inFront: boolean) => void) => () => void;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  now: () => number;
  isFade: (pixels: Pixels) => boolean;
  shopArea: (
    template: ShopTemplate,
    match: ShopMatch,
    extra: number,
    width: number,
    height: number,
  ) => Promise<Region | null>;
  findExpLabel: (
    frame: ImageData,
    near: Point | null,
    wholeFrame: boolean,
  ) => Promise<Point | null>;
  readExpLine: (frame: Pixels, label: Point) => ExpReading | null;
  messageReader: () => Promise<ReadMessages>; // needs the item names, so it takes a moment
  grids?: GridWatcherIo; // the grid watcher's, when a test stands in for it
  startLook: (previousGrab: number | null) => LookTimer;
};

// Waits, but wakes up early when stopped, so End never has to wait it out.
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

const GAME: ScreenIo = {
  findGame: async () => findWindow(await window.shellApi.listWindows(), loadWindowName()),
  template: loadTemplate,
  setGame: (sourceId) => {
    window.shellApi.setScanGame(sourceId).catch(() => {});
  },
  onGameInFront: (listener) => window.shellApi.onGameInFront(listener),
  sleep,
  now: Date.now,
  isFade,
  shopArea,
  findExpLabel,
  readExpLine,
  messageReader: async () => {
    const items = await window.shellApi.listItemNames();
    if (items.length === 0) throw new Error("the item list isn't there yet");
    return createMessageReader(items);
  },
  startLook,
};

// Moves a match found in a part of the window to where it is in the whole window.
function inWindow(match: ShopMatch, area: Point | null): ShopMatch {
  const dx = area?.x ?? 0;
  const dy = area?.y ?? 0;
  const move = (point: Point) => ({ x: point.x + dx, y: point.y + dy });
  return {
    ...match,
    anchor: move(match.anchor),
    region: { ...match.region, ...move(match.region) },
    layoutOrigin: move(match.layoutOrigin),
  };
}

export function createScreenWatcher(
  game: { capture: CaptureShare; place: PlaceWatcher; shops: ShopWatcher },
  io: ScreenIo = GAME,
): ScreenWatcher {
  const { capture, place, shops } = game;
  let pace = SLOW_PACE;
  let status: ScreenStatus = { kind: 'starting' };
  let running: { stop: AbortController; loop: Promise<void> } | null = null;
  let template: ShopTemplate | null = null;
  let shopsDone: Promise<unknown> = Promise.resolve();
  let wake = () => {}; // ends the wait between looks early: the pace changed

  const listeners: { [K in keyof Facts]: Set<Listener<K>> } = {
    status: new Set(),
    fade: new Set(),
    shop: new Set(),
    windows: new Set(),
    exp: new Set(),
    messages: new Set(),
    quickSlots: new Set(),
    error: new Set(),
    looked: new Set(),
  };

  // Tells each listener in turn, waiting for each; one that throws doesn't stop the others.
  async function emit<K extends keyof Facts>(name: K, fact: Facts[K]): Promise<unknown[]> {
    const said: unknown[] = [];
    for (const listener of [...listeners[name]]) {
      try {
        said.push(await listener(fact));
      } catch (err) {
        console.error(`A ${name} listener failed`, err);
      }
    }
    return said;
  }

  // Told only when it changes: another kind, or another window.
  const setStatus = async (next: ScreenStatus) => {
    const sourceOf = (s: ScreenStatus) => ('source' in s ? s.source.id : null);
    if (next.kind === status.kind && sourceOf(next) === sourceOf(status)) return;
    status = next;
    await emit('status', next);
  };

  // The open windows are looked at only while someone listens: a whole-frame search each costs
  // ~165 ms. A watcher of its own for each stretch of listening: it says what's open afresh.
  let grids: GridWatcher | null = null;
  let windowsBefore: OpenWindows | null = null;
  const gridWatcher = (): GridWatcher => {
    grids ??= createGridWatcher((_, before) => {
      windowsBefore = before;
    }, io.grids);
    return grids;
  };

  async function run(stop: AbortSignal) {
    let stream: CaptureStream | null = null;
    let source: CaptureSource | null = null;
    let area: Region | null = null; // the open shop's part of the window, for the next look
    let wholeSize: { width: number; height: number } | null = null;
    let lastWholeAt = 0;
    let areaFailures = 0;
    let previousGrab: number | null = null;
    let label: Point | null = null; // where the EXP. label was last found
    let lastLabelSearch = -Infinity;
    let lastExp = -Infinity;
    let anyShop = false; // someone else's or yours
    let over = false; // the loop below has ended

    // Main says when the game comes to the front or leaves it, and again for each new capture
    // (after setGame). Until it has, full speed.
    let inFront = true;
    const stopFrontWatch = io.onGameInFront((front) => {
      inFront = front;
      stream?.setMaxFrameRate(inFront ? null : AWAY_FPS).catch(() => {}); // closed meanwhile
    });

    const nap = (ms: number) =>
      new Promise<void>((resolve) => {
        wake = resolve;
        void io.sleep(ms, stop).then(resolve);
      });

    // Looks of its own at one part of the window, beside the loop below. None while a shop is open:
    // you pick nothing up and use nothing then, and the scan needs the time. `part`: null while it
    // isn't known where to look. `look`'s errors are told once, until it works again.
    const watchPart = async (
      source: 'messages' | 'quickSlots',
      part: (size: { width: number; height: number }) => Region | null,
      look: (pixels: ImageData, at: number) => Promise<unknown>,
      retryAfter: () => number,
    ) => {
      let lastFrameAt = 0;
      let failing = false;
      while (!stop.aborted && !over) {
        await io.sleep(PART_LOOK_MS, stop);
        if (stop.aborted || !stream || !wholeSize || anyShop) continue;
        const region = part(wholeSize);
        if (!region || region.x < 0 || region.y < 0) continue;
        try {
          // Fails when the window was just resized or lost: the loop below finds out.
          const frame = await stream.grab(region).catch(() => null);
          if (!frame) continue;
          // The game may not have drawn a new one since.
          const drawnAt = frame.capturedAt.getTime() - frame.ageMs;
          if (drawnAt - lastFrameAt < PART_LOOK_MS / 4) continue;
          lastFrameAt = drawnAt;
          await look(frame.pixels, drawnAt);
          failing = false;
        } catch (error) {
          if (!failing) await emit('error', { source, error });
          failing = true;
          await io.sleep(retryAfter(), stop);
        }
      }
    };

    let read: ReadMessages | null = null;
    const watchMessages = () =>
      watchPart(
        'messages',
        messageArea,
        async (pixels, at) => {
          read ??= await io.messageReader();
          await emit('messages', { lines: read(pixels), at });
        },
        () => (read ? ERROR_WAIT_MS : NAMES_RETRY_MS),
      );
    // The quick slots keep their place next to the EXP label.
    const watchQuickSlots = () =>
      watchPart(
        'quickSlots',
        (size) => label && quickSlotArea(label, size),
        (area, at) => emit('quickSlots', { area, at }),
        () => ERROR_WAIT_MS,
      );
    const parts = [
      ...(listeners.messages.size > 0 ? [watchMessages()] : []),
      ...(listeners.quickSlots.size > 0 ? [watchQuickSlots()] : []),
    ];

    const lose = async () => {
      stream?.close();
      stream = null;
      source = null;
      area = null;
      wholeSize = null;
      await setStatus({ kind: 'lost' });
    };

    try {
      while (!stop.aborted) {
        // (Re)connect to the game window, found by its title.
        if (!stream || !source) {
          try {
            source = await io.findGame();
            stream = source ? await capture.open(source.id) : null;
          } catch {
            stream = null;
          }
          if (!source || !stream) {
            await lose();
            await nap(WINDOW_RETRY_MS);
            continue;
          }
          io.setGame(source.id);
          template = io.template(); // calibrated again meanwhile, perhaps
          await setStatus({ kind: 'watching', source });
        }
        const live: CaptureStream = stream;
        const game: CaptureSource = source;
        const { fast } = pace;
        const timing = fast ? FAST : SLOW;
        const wholeShopSearch = timing.wholeShopSearch;

        const timer: LookTimer | null = fast && pace.measure ? io.startLook(previousGrab) : null;
        previousGrab = timer?.startedAt ?? null;
        let channelList: ChannelList | null = null; // what this look read of the channel list
        // Ends a look: the wait for the next one, then its record.
        const finish = async (frame: PixelFrame, kind: LookKind, wait: number, around = false) => {
          if (wait > 0) await nap(wait);
          else await Promise.race([live.nextFrame(), nap(FRAME_WAIT_MS)]);
          timer?.step('wait');
          await emit('looked', { frame, kind, timer, lookedAround: around, channelList });
        };

        let frame: PixelFrame | null = null;
        let sighting: ShopSighting | null = null;
        // The shop's part of the window, unless the whole one is due. Never while collecting
        // test frames: those are whole frames.
        if (
          area &&
          template &&
          !pace.wholeOnly &&
          areaFailures < AREA_GIVE_UP &&
          io.now() - lastWholeAt < WHOLE_FRAME_MS
        ) {
          frame = await live.grab(area).catch(() => null);
          timer?.step('grab');
          areaFailures = frame ? 0 : areaFailures + 1;
          if (!frame) area = null; // the window may have changed size: the whole frame says
        }
        // The shop around where it was, in its part of the window. Not there: it moved or closed,
        // so this look takes the whole window after all, and searches it as any other look does.
        if (frame?.area && template) {
          sighting = await shops.look(frame.pixels, template, {
            area: frame.area,
            wholeEvery: wholeShopSearch,
          });
          timer?.step('find-near');
          if (!sighting) {
            area = null;
            frame = null;
          }
        }
        if (!frame) {
          try {
            frame = await live.grab();
          } catch {
            await lose();
            await nap(WINDOW_RETRY_MS);
            continue;
          }
          timer?.step('grab'); // added to an area's grab, when this look grabbed both
        }
        timer?.frameAge(frame.ageMs);
        const { width, height }: { width: number; height: number } = frame.pixels;
        timer?.addMain({
          grabHelper: frame.helperMs,
          grabKpx: Math.round((width * height) / 1000),
        });
        if (!frame.area) {
          lastWholeAt = io.now();
          wholeSize = { width, height };
        }
        const now = io.now();

        if (now - live.lastFrameAt() > FROZEN_MS) {
          await setStatus({ kind: 'frozen', source: game });
          await finish(frame, 'frozen', timing.frozen);
          continue;
        }
        await setStatus({ kind: 'watching', source: game });

        // A fade means you're on your way somewhere, and there's nothing to read in it. A part of
        // the window says nothing about the whole.
        const faded = !frame.area && io.isFade(frame.pixels);
        timer?.step('fade-check');
        if (faded) {
          await emit('fade', { frame, at: now }); // first: a test frame of what led to it
          place.fade();
          await finish(frame, 'fade', timing.fade);
          continue;
        }

        // A shop, unless no search of the whole window is due and the last spot has none: a glance.
        let kind: LookKind = 'glance';
        let wait = timing.look;
        let shopOpen = false; // someone else's
        try {
          if (template && !sighting) {
            sighting = await shops.look(frame.pixels, template, {
              area: null,
              wholeEvery: wholeShopSearch,
            });
            timer?.step(sighting?.wholeDue ? 'find' : 'find-near');
          }
          if (template && sighting) {
            const { whose } = sighting;
            kind = whose === 'mine' ? 'own-shop' : whose ? 'shop-same' : 'no-shop';
            // Your own shop and someone else's as fast as the game draws; none, at a glance's pace.
            wait = fast && whose ? 0 : timing.look;
            shopOpen = whose === 'theirs';
            area =
              whose === 'theirs' && wholeSize
                ? await io.shopArea(
                    template,
                    inWindow(sighting.match, frame.area),
                    SHOP_MARGIN,
                    wholeSize.width,
                    wholeSize.height,
                  )
                : null;
            const fact = { sighting, frame, window: wholeSize, source: game, timer };
            const told = emit('shop', fact);
            shopsDone = told;
            for (const outcome of (await told) as ShopOutcome[]) {
              if (outcome?.kind) kind = outcome.kind;
              if (outcome?.wait !== undefined) wait = Math.max(wait, outcome.wait);
            }
          }
        } catch (error) {
          kind = 'error';
          wait = ERROR_WAIT_MS;
          await emit('error', { source: 'shop', error });
        }

        anyShop = Boolean(sighting?.whose);

        // The place and the windows need the whole window; while a shop is open they look only
        // every half second anyway. Not after an error: the next look tries again.
        const around = !frame.area && kind !== 'error';
        if (around) {
          try {
            channelList = await place.look(frame.pixels, shopOpen);
          } catch (error) {
            await emit('error', { source: 'place', error });
          }
          if (listeners.windows.size > 0) {
            try {
              // Only a frame the watcher looked at: on any other, the tab it knows may be the one
              // you just left.
              windowsBefore = null;
              const watcher = gridWatcher();
              if (await watcher.look(frame.pixels, shopOpen)) {
                const before = windowsBefore as OpenWindows | null;
                await emit('windows', { windows: watcher.current(), before, frame });
              }
            } catch (error) {
              await emit('error', { source: 'windows', error });
            }
          }
        }
        if (!frame.area && listeners.exp.size > 0 && now - lastExp >= EXP_LOOK_MS) {
          lastExp = now;
          try {
            const search = label === null && now - lastLabelSearch >= LABEL_SEARCH_MS;
            if (search) lastLabelSearch = now;
            label = await io.findExpLabel(frame.pixels, label, search);
            const reading = label ? io.readExpLine(frame.pixels, label) : null;
            await emit('exp', { reading, at: now });
          } catch (error) {
            await emit('error', { source: 'exp', error });
          }
        }
        timer?.step('look-around');
        await finish(frame, kind, wait, around);
      }
    } finally {
      over = true;
      stopFrontWatch();
      await Promise.all(parts);
      (stream as CaptureStream | null)?.close();
    }
  }

  return {
    start() {
      if (running) return;
      const stop = new AbortController();
      running = { stop, loop: run(stop.signal) };
    },
    async stop() {
      if (!running) return;
      const { stop, loop } = running;
      running = null;
      stop.abort();
      await loop;
    },
    setPace(next) {
      const faster = next.fast && !pace.fast;
      pace = next;
      if (faster) template = io.template(); // calibrated meanwhile, perhaps
      wake();
    },
    status: () => status,
    on(name, listener) {
      const set = listeners[name] as Set<typeof listener>;
      set.add(listener);
      return () => {
        set.delete(listener);
        if (name === 'windows' && set.size === 0) grids = null;
      };
    },
    idle: () => shopsDone.then(() => {}),
  };
}
