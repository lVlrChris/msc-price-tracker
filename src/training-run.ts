import type { MinimapSize, MapReading, Point } from '../shared/types';
import type { CaptureShare, CaptureStream } from './capture';
import { readExpLine } from './exp-reading';
import { isOwnShop } from './own-shop';
import { isFade } from './place-reading';
import type { PlaceWatcher } from './place-watcher';
import { findWindow, loadTemplate, loadWindowName } from './scan-settings';
import { findExpLabel, findShop, findShopNear, MATCH_THRESHOLD } from './template-match';
import {
  hasGain,
  settle,
  startTraining,
  withExp,
  withFade,
  withMap,
  type ExpSample,
  type MapSession,
  type Training,
} from './training';

// Training for as long as the game panel is open, whichever view it shows: EXP keeps counting
// while a shop is open, and the sessions are there when training shows again. It lives outside
// any component; the training view subscribes to what it says (`state`, `subscribe`).

// One look a second: EXP changes a few times a minute, so faster says nothing more.
const LOOK_MS = 1000;
// A status bar not where it was is searched for in the whole frame this rarely (~165 ms each).
const LABEL_SEARCH_MS = 5000;
// A shop opened outside the market is looked for where the last one was on every look, and in
// the whole frame this often (~165 ms each): it shows within a few seconds of opening.
const SHOP_SEARCH_MS = 3000;
// No EXP bar for this long, outside a fade: say so.
const NO_BAR_MS = 5000;
// How often a session that gains EXP is saved: a crash loses at most this much.
const SAVE_MS = 10_000;
// The game animates all the time; no new frame for this long means it's minimised.
const FROZEN_MS = 10_000;
const WINDOW_RETRY_MS = 3000;
const LOG_LENGTH = 4;

export type Phase = 'starting' | 'training' | 'ending' | 'stopped';
export type Problem = 'window-lost' | 'frozen' | 'no-bar' | { error: string };
export type LogEntry = { id: number; at: Date; text: string; tone?: 'warn' | 'error' };

export type TrainingState = {
  phase: Phase;
  problem: Problem | null;
  training: Training;
  fadedAt: number | null; // when the screen last faded with no map read since
  minimapSize: MinimapSize | null; // as last seen; null when it isn't
  log: LogEntry[];
  startedAt: number; // when the panel's training run started, for the header's clock
};

// What training shares with the rest of the game panel.
export type TrainingGame = {
  capture: CaptureShare;
  watcher: PlaceWatcher;
  scanShowing: () => boolean; // the scan is up: it looks for shops itself
  onShop: (open: boolean) => void; // a shop opened: the panel shows the scan while it's open
};

export type TrainingRun = {
  state: () => TrainingState;
  subscribe: (listener: () => void) => () => void;
  start: (game: TrainingGame) => void;
  // Stops after the current look, saving the session.
  stop: () => Promise<void>;
  // A line for the event log, from the view (a button that failed).
  note: (text: string, tone?: LogEntry['tone']) => void;
};

type Log = (text: string, tone?: LogEntry['tone']) => void;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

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

// Saves one map session at a time: created on its first save once it has gained EXP, then
// updated with the readings since. Readings are kept until a save takes them.
function createSaver() {
  let id: number | null = null;
  let pending: ExpSample[] = [];
  let failing = false;

  return {
    add(sample: ExpSample) {
      pending.push(sample);
    },
    // A new map session from `from`: readings before it belonged to the one just saved.
    reset(from: number) {
      id = null;
      pending = pending.filter((reading) => reading.at >= from);
    },
    async save(session: MapSession, endedAt: number, log: Log) {
      const progress = session.progress;
      if (!progress || !hasGain(session)) return;
      const due = pending.filter((reading) => reading.at <= endedAt);
      const readings = id === null ? [progress.start, ...due] : due;
      try {
        id = await window.shellApi.saveTraining({
          id,
          mapId: session.map?.mapId ?? null,
          mapNameRaw: session.map?.rawName ?? null,
          startedAt: new Date(session.startedAt),
          endedAt: new Date(endedAt),
          expGained: Math.round(progress.gained),
          levelsGained: progress.levels,
          deaths: progress.deaths,
          expLost: progress.lost,
          readings: readings.map((r) => ({ at: new Date(r.at), exp: r.exp, percent: r.percent })),
        });
        pending = pending.filter((reading) => reading.at > endedAt);
        if (failing) log('Saving works again');
        failing = false;
      } catch (err) {
        // Kept for the next try.
        if (!failing) log(`Not saved: ${errorText(err)}`, 'error');
        failing = true;
      }
    },
  };
}

export function createTrainingRun(): TrainingRun {
  const now = Date.now();
  let state: TrainingState = {
    phase: 'starting',
    problem: null,
    training: startTraining(now),
    fadedAt: null,
    minimapSize: null,
    log: [],
    startedAt: now,
  };
  const listeners = new Set<() => void>();
  // A new state only when something changed, so a view redraws only then.
  const set = (patch: Partial<TrainingState>) => {
    const changed = (Object.keys(patch) as (keyof TrainingState)[]).some(
      (key) => patch[key] !== state[key],
    );
    if (!changed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  let logId = 0;
  const addLog: Log = (text, tone) =>
    set({ log: [{ id: ++logId, at: new Date(), text, tone }, ...state.log].slice(0, LOG_LENGTH) });

  const saver = createSaver();
  let shopAnchor: Point | null = null; // where a shop window was last found: one opens there
  let running: { stop: AbortController; loop: Promise<void> } | null = null;

  // A session that ends is saved as it was when it ended: where you left its map, if you were
  // away from it.
  const publish = async (next: Training) => {
    const before = state.training;
    if (next === before) return;
    set({ training: next });
    if (next.current.startedAt !== before.current.startedAt) {
      const ended = before.away?.left ?? before.current;
      await saver.save(ended, before.away?.since ?? next.current.startedAt, addLog);
      saver.reset(next.current.startedAt);
      const name = next.current.map?.name ?? 'an unknown map';
      addLog(hasGain(ended) ? `Now training in ${name}` : `Now in ${name}`);
    } else if (next.away && !before.away) {
      const name = next.away.next.map?.name ?? 'another map';
      addLog(`In ${name}: back within 5 minutes and this session goes on`);
    } else if (before.away && !next.away) {
      addLog(`Back in ${next.current.map?.name ?? 'the map'}`);
    }
  };

  // From finding the game window to `stop`. The game is only ever watched.
  async function run(stop: AbortSignal, game: TrainingGame) {
    const windowName = loadWindowName();
    // The scan's calibration, to see a shop opened here. Without one, shops aren't looked for.
    const template = loadTemplate();
    let stream: CaptureStream | null = null;
    let lost = false;
    let label: Point | null = null; // where the EXP. label was last found
    let lastSearch = 0;
    let lastShopSearch = 0;
    let barSeenAt = Date.now();
    let lastSave = Date.now();

    // Map readings arrive inside a look at the minimap, this loop's or the scan's; they're
    // applied after this loop's look.
    let readMap: MapReading | null = null;
    const unsubscribe = game.watcher.subscribe((place) => {
      if (place.map) readMap = place.map;
    });
    const known = game.watcher.current().map;
    if (known) await publish(withMap(state.training, known, Date.now()));

    try {
      while (!stop.aborted) {
        if (!stream) {
          try {
            const source = findWindow(await window.shellApi.listWindows(), windowName);
            stream = source ? await game.capture.open(source.id) : null;
            if (source) window.shellApi.setScanGame(source.id).catch(() => {}); // for attaching
          } catch {
            stream = null;
          }
          if (!stream) {
            if (!lost) addLog("Can't find the game window", 'warn');
            lost = true;
            set({ problem: 'window-lost' });
            await sleep(WINDOW_RETRY_MS, stop);
            continue;
          }
          if (lost) addLog('Found the game window again');
          else if (state.phase === 'starting') addLog('Training: watching the EXP bar');
          lost = false;
          set({ problem: null, phase: 'training' });
        }

        try {
          const frame = await stream.grab();
          const now = Date.now();
          if (now - stream.lastFrameAt() > FROZEN_MS) {
            set({ problem: 'frozen' });
            await sleep(LOOK_MS, stop);
            continue;
          }
          const { pixels } = frame;
          await publish(settle(state.training, now));

          if (isFade(pixels)) {
            game.watcher.fade();
            if (state.fadedAt === null) set({ fadedAt: now });
            await publish(withFade(state.training, now));
            barSeenAt = now; // no bar to see in a fade
            await sleep(LOOK_MS / 4, stop); // quick, to catch the next map coming in
            continue;
          }

          // A shop window, yours or another's: the scan shows while it's open, and looks for it
          // itself while it does.
          if (template && !game.scanShowing()) {
            const whole = now - lastShopSearch >= SHOP_SEARCH_MS;
            if (whole) lastShopSearch = now;
            const near = shopAnchor && (await findShopNear(pixels, template, shopAnchor));
            const match = near ?? (whole ? await findShop(pixels, template, null) : null);
            if (
              match &&
              (match.score >= MATCH_THRESHOLD || isOwnShop(pixels, match.layoutOrigin))
            ) {
              shopAnchor = match.anchor;
              addLog('A shop opened: reading it');
              game.onShop(true);
            }
          }

          await game.watcher.look(pixels, false);
          set({ minimapSize: game.watcher.minimap()?.size ?? null });
          if (readMap) {
            const map = readMap;
            readMap = null;
            set({ fadedAt: null });
            await publish(withMap(state.training, map, now));
          }

          const search = label === null && now - lastSearch >= LABEL_SEARCH_MS;
          if (search) lastSearch = now;
          const found = await findExpLabel(pixels, label, search);
          if (found) label = found;
          const reading = found ? readExpLine(pixels, found) : null;
          if (reading) {
            barSeenAt = now;
            const sample = { ...reading, at: now };
            const next = withExp(state.training, sample);
            if (next !== state.training) {
              saver.add(sample);
              await publish(next);
            }
            set({ problem: null });
          } else {
            if (!found) label = null;
            set({ problem: now - barSeenAt > NO_BAR_MS ? 'no-bar' : null });
          }

          // While you're away the session waits: what you gain is saved once you're back, or
          // with the map you stayed in.
          if (now - lastSave >= SAVE_MS && !state.training.away) {
            lastSave = now;
            await saver.save(state.training.current, now, addLog);
          }
        } catch (err) {
          set({ problem: { error: errorText(err) } });
          addLog(`Couldn't read the game: ${errorText(err)}`, 'error');
          if (/closed|not found|gone/i.test(errorText(err))) {
            stream?.close();
            stream = null;
          }
        }
        await sleep(LOOK_MS, stop);
      }
    } finally {
      unsubscribe();
      (stream as CaptureStream | null)?.close();
      // Away, the session was saved last just before you left, which is where it ends.
      if (!state.training.away) await saver.save(state.training.current, Date.now(), addLog);
      set({ phase: 'stopped' });
    }
  }

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(game) {
      if (running) return;
      const stop = new AbortController();
      running = { stop, loop: run(stop.signal, game) };
    },
    note: addLog,
    async stop() {
      if (!running) return;
      const { stop, loop } = running;
      running = null;
      stop.abort();
      await loop;
    },
  };
}
