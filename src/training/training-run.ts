import type { MinimapSize, MapReading, TrainingSave } from '../../shared/types';
import type { PlaceWatcher } from '../vision/place-watcher';
import type { ScreenWatcher } from '../game/screen-watcher';
import { formatClockTime } from '../ui/format';
import { createMessageLog } from './message-log';
import {
  gainedAt,
  hasGain,
  resumeTraining,
  settle,
  startTraining,
  withExp,
  withFade,
  withMap,
  withMessages,
  type ExpSample,
  type MapSession,
  type Training,
} from './training';

// Training for as long as the game panel is open, whichever view it shows: EXP keeps counting
// while a shop is open, and the sessions are there when training shows again. It lives outside
// any component; the training view subscribes to what it says (`state`, `subscribe`). It looks at
// nothing itself: the screen watcher tells it the EXP line once a second, the messages at the
// bottom right, each fade, and whether the game window is there, and the place watcher tells it the map.

// No EXP bar for this long, outside a fade: say so.
const NO_BAR_MS = 5000;
// How often a session that gains EXP is saved: a crash loses at most this much.
const SAVE_MS = 10_000;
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
  unsaved: boolean; // the last save failed, and is tried again
};

// What training listens to.
export type TrainingGame = {
  screen: ScreenWatcher;
  watcher: PlaceWatcher; // the map and channel
};

export type TrainingRun = {
  state: () => TrainingState;
  subscribe: (listener: () => void) => () => void;
  start: (game: TrainingGame) => void;
  // Stops listening and saves the session.
  stop: () => Promise<void>;
  // A line for the event log, from the view (a button that failed).
  note: (text: string, tone?: LogEntry['tone']) => void;
};

type Log = (text: string, tone?: LogEntry['tone']) => void;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Saves one map session at a time: created on its first save once it has gained EXP, then
// updated with the readings since. Readings are kept until a save takes them, and so is a session
// that ended while saving failed. `onFailing` hears whether the last save failed, when that changes.
export function createSaver(log: Log, onFailing: (failing: boolean) => void) {
  let id: number | null = null;
  let pending: ExpSample[] = [];
  let last: TrainingSave | null = null; // the session's last save, when it failed
  let owed: TrainingSave[] = []; // ended, and not saved yet
  let failing = false;
  const setFailing = (next: boolean) => {
    if (next === failing) return;
    failing = next;
    onFailing(next);
  };

  return {
    add(sample: ExpSample) {
      pending.push(sample);
    },
    // Carries on a session saved before: its readings are all saved already.
    resume(savedId: number) {
      id = savedId;
      pending = [];
    },
    // A new map session from `from`: readings before it belonged to the one just saved.
    reset(from: number) {
      if (last) owed.push(last);
      last = null;
      id = null;
      pending = pending.filter((reading) => reading.at >= from);
    },
    async save(session: MapSession, endedAt: number) {
      const { progress, loot } = session;
      const due = pending.filter((reading) => reading.at <= endedAt);
      if (progress && hasGain(session)) {
        const readings = id === null ? [progress.start, ...due] : due;
        last = {
          id,
          mapId: session.map?.mapId ?? null,
          mapNameRaw: session.map?.rawName ?? null,
          startedAt: new Date(session.startedAt),
          endedAt: new Date(endedAt),
          expGained: Math.round(progress.gained),
          levelsGained: progress.levels,
          deaths: progress.deaths,
          expLost: progress.lost,
          loot: loot && { mesos: loot.mesos, items: loot.items },
          readings: readings.map((r) => ({
            at: new Date(r.at),
            exp: r.exp,
            percent: r.percent,
            mesos: loot && gainedAt(loot.points, r.at),
          })),
        };
      }
      if (!last && owed.length === 0) return;
      try {
        // Oldest first, so the session saved last is the one to carry on after a reload.
        for (; owed.length > 0; owed = owed.slice(1)) await window.shellApi.saveTraining(owed[0]);
        if (last) {
          id = await window.shellApi.saveTraining(last);
          last = null;
          pending = pending.filter((reading) => reading.at > endedAt);
        }
        if (failing) log('Saving works again');
        setFailing(false);
      } catch (err) {
        // Kept for the next try.
        if (!failing) log(`Not saved: ${errorText(err)}`, 'error');
        setFailing(true);
      }
    },
  };
}

export function createTrainingRun(): TrainingRun {
  let state: TrainingState = {
    phase: 'starting',
    problem: null,
    training: startTraining(Date.now()),
    fadedAt: null,
    minimapSize: null,
    log: [],
    unsaved: false,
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

  const saver = createSaver(addLog, (unsaved) => set({ unsaved }));
  let running: { stop: () => Promise<void> } | null = null;

  // A run that hasn't trained yet carries on the session saved last, if it ended within the
  // away grace: a reload, or the panel closed and opened again, doesn't split a session in two.
  const resume = async () => {
    const { current, earlier } = state.training;
    if (current.progress || earlier.length > 0) return;
    try {
      const saved = await window.shellApi.latestTraining();
      const resumed = saved && resumeTraining(saved, Date.now());
      if (!saved || !resumed) return;
      saver.resume(saved.id);
      set({ training: resumed });
      const name = resumed.current.map?.name ?? 'an unknown map';
      addLog(`Carrying on in ${name}, since ${formatClockTime(resumed.current.startedAt)}`);
    } catch (err) {
      addLog(`Couldn't load the last session: ${errorText(err)}`, 'warn');
    }
  };

  // A session that ends is saved as it was when it ended: where you left its map, if you were
  // away from it.
  const publish = async (next: Training) => {
    const before = state.training;
    if (next === before) return;
    set({ training: next });
    if (next.current.startedAt !== before.current.startedAt) {
      const ended = before.away?.left ?? before.current;
      await saver.save(ended, before.away?.since ?? next.current.startedAt);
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

  // From `start` to `stop`; returns the way to stop. The screen watcher tells one fact at a time
  // and waits for each listener, so these never overlap. Only messages can come in between: that
  // listener does all it does at once.
  function listen(game: TrainingGame): () => Promise<void> {
    let lost = false;
    let barSeenAt = Date.now();
    let lastSave = Date.now();
    const messages = createMessageLog();
    let firstLook = true;

    // Map readings arrive inside a look at the minimap; they're applied with that look's EXP line.
    // Nothing is applied before the last session is loaded: every fact waits for `ready`.
    let readMap: MapReading | null = null;
    const ready = resume().then(async () => {
      const known = game.watcher.current().map;
      if (known) await publish(withMap(state.training, known, Date.now()));
    });

    const stops = [
      game.watcher.subscribe((place) => {
        if (place.map) readMap = place.map;
      }),
      game.screen.on('status', (status) => {
        if (status.kind === 'lost') {
          if (!lost) addLog("Can't find the game window", 'warn');
          lost = true;
          set({ problem: 'window-lost' });
        } else if (status.kind === 'frozen') {
          set({ problem: 'frozen' });
        } else if (status.kind === 'watching') {
          if (lost) addLog('Found the game window again');
          else if (state.phase === 'starting') addLog('Training: watching the EXP bar');
          lost = false;
          set({ problem: null, phase: 'training' });
        }
      }),
      game.screen.on('fade', async ({ at }) => {
        await ready;
        await publish(settle(state.training, at));
        if (state.fadedAt === null) set({ fadedAt: at });
        await publish(withFade(state.training, at));
        barSeenAt = at; // no bar to see in a fade
      }),
      game.screen.on('exp', async ({ reading, at }) => {
        await ready;
        await publish(settle(state.training, at));
        set({ minimapSize: game.watcher.minimap()?.size ?? null });
        if (readMap) {
          const map = readMap;
          readMap = null;
          set({ fadedAt: null });
          await publish(withMap(state.training, map, at));
        }
        if (reading) {
          barSeenAt = at;
          const sample = { ...reading, at };
          const next = withExp(state.training, sample);
          if (next !== state.training) {
            saver.add(sample);
            await publish(next);
          }
          set({ problem: null });
        } else {
          set({ problem: at - barSeenAt > NO_BAR_MS ? 'no-bar' : null });
        }
        // While you're away the session waits: what you gain is saved once you're back, or
        // with the map you stayed in.
        if (at - lastSave >= SAVE_MS && !state.training.away) {
          lastSave = at;
          await saver.save(state.training.current, at);
        }
      }),
      game.screen.on('messages', async ({ lines, at }) => {
        await ready;
        // What's on screen at the first look was there before: a reload counted it already.
        const fresh = messages.add(lines, at);
        if (lines.length > 0) {
          set({ training: withMessages(state.training, firstLook ? [] : fresh, at) });
        }
        firstLook = false;
      }),
      game.screen.on('error', ({ source, error }) => {
        // Training goes on without loot.
        if (source === 'messages') addLog(`Couldn't read the loot: ${errorText(error)}`, 'warn');
        // A shop is the scan's to say, and your inventory the grid reader's.
        if (source !== 'exp' && source !== 'place') return;
        set({ problem: { error: errorText(error) } });
        addLog(`Couldn't read the game: ${errorText(error)}`, 'error');
      }),
    ];

    // The screen watcher may be watching already: training starts where it is.
    const status = game.screen.status();
    if (status.kind === 'watching') set({ phase: 'training' });

    return async () => {
      for (const stop of stops) stop();
      // Away, the session was saved last just before you left, which is where it ends.
      if (!state.training.away) await saver.save(state.training.current, Date.now());
      set({ phase: 'stopped' });
    };
  }

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(game) {
      if (running) return;
      running = { stop: listen(game) };
    },
    note: addLog,
    async stop() {
      if (!running) return;
      const { stop } = running;
      running = null;
      await stop();
    },
  };
}
