import type { MapReading, SavedTraining } from '../../shared/types';
import type { ExpReading } from './exp-reading';

// Training: EXP gained over time, one session per map. Pure, so it's unit-tested; the training
// loop (TrainingPanel.tsx) holds the state and feeds it what it reads. docs/training-plan.md has
// the reasoning.

export type ExpSample = ExpReading & { at: number };

// A drop in the EXP bar this large is a level-up: you were near the end of the old level and
// are near the start of the new one. Dying costs at most 10% of a level, so anything smaller is
// a death. Only a kill worth more than 40% of a level could fool this, which happens only at
// the lowest levels.
const LEVEL_UP_DROP = 40;
// The game shows the percentage to two decimals, rounded or cut off: either way the real value
// is within this of what it shows.
const PERCENT_SLACK = 0.01;

// What the current level needs in all, narrowed by every reading at this level: each one says
// exp / percent, give or take the percentage's last digit. high is Infinity until a reading
// at a high enough percentage bounds it.
export type Needed = { low: number; high: number };

export type Progress = {
  start: ExpSample;
  last: ExpSample;
  gained: number;
  levels: number;
  deaths: number;
  lost: number; // EXP lost to deaths
  needed: Needed;
  // EXP gained so far at each reading that changed it, from 0 at `start`: what the rate is
  // worked out from.
  points: { at: number; gained: number }[];
};

function neededFrom({ exp, percent }: ExpReading): Needed {
  const high = percent > PERCENT_SLACK ? (exp * 100) / (percent - PERCENT_SLACK) : Infinity;
  return { low: (exp * 100) / (percent + PERCENT_SLACK), high };
}

// Both ranges together. When they don't overlap, one of them was a misreading or the level
// changed unseen: trust the newer one.
function narrow(known: Needed, reading: ExpReading): Needed {
  const next = neededFrom(reading);
  const low = Math.max(known.low, next.low);
  const high = Math.min(known.high, next.high);
  return low <= high ? { low, high } : next;
}

// The best guess at what the level needs: the middle of what's known, or what the last
// reading alone says when the top is still open.
export function neededExp({ needed, last }: Progress): number {
  if (Number.isFinite(needed.high)) return Math.round((needed.low + needed.high) / 2);
  return last.percent > 0 ? Math.round((last.exp * 100) / last.percent) : needed.low;
}

export function startProgress(sample: ExpSample): Progress {
  return {
    start: sample,
    last: sample,
    gained: 0,
    levels: 0,
    deaths: 0,
    lost: 0,
    needed: neededFrom(sample),
    points: [{ at: sample.at, gained: 0 }],
  };
}

// The same progress, carried into a new session: what was gained before isn't this session's.
export function restartProgress(progress: Progress, at: number): Progress {
  return { ...startProgress({ ...progress.last, at }), needed: progress.needed };
}

// Adds a reading. Returns the same object when it changes nothing, so a caller can tell.
export function addSample(progress: Progress, sample: ExpSample): Progress {
  const { last } = progress;
  if (sample.exp === last.exp && sample.percent === last.percent) return progress;
  const at = sample.at;

  if (sample.exp > last.exp && sample.percent >= last.percent) {
    const gained = progress.gained + sample.exp - last.exp;
    return {
      ...progress,
      last: sample,
      gained,
      needed: narrow(progress.needed, sample),
      points: [...progress.points, { at, gained }],
    };
  }
  if (sample.exp < last.exp && last.percent - sample.percent >= LEVEL_UP_DROP) {
    const leftInLevel = Math.max(0, neededExp(progress) - last.exp);
    const gained = progress.gained + leftInLevel + sample.exp;
    return {
      ...progress,
      last: sample,
      gained,
      levels: progress.levels + 1,
      needed: neededFrom(sample),
      points: [...progress.points, { at, gained }],
    };
  }
  if (sample.exp < last.exp && sample.percent <= last.percent) {
    return {
      ...progress,
      last: sample,
      deaths: progress.deaths + 1,
      lost: progress.lost + last.exp - sample.exp,
      needed: narrow(progress.needed, sample),
    };
  }
  // EXP and percentage moved opposite ways: not something the game does, so a misreading.
  return progress;
}

const HOUR_MS = 3_600_000;

// EXP gained by `at`: the last point at or before it.
function gainedAt(points: Progress['points'], at: number): number {
  let gained = 0;
  for (const point of points) {
    if (point.at > at) break;
    gained = point.gained;
  }
  return gained;
}

// EXP an hour over the `windowMs` before `at` (or since the start, when that's shorter).
// Null in the first minute: one kill in ten seconds says nothing about an hour.
export const MIN_RATE_MS = 60_000;

export function ratePerHour(progress: Progress, at: number, windowMs: number): number | null {
  const from = Math.max(progress.start.at, at - windowMs);
  const span = at - from;
  if (span < MIN_RATE_MS) return null;
  const gained = gainedAt(progress.points, at) - gainedAt(progress.points, from);
  return (gained * HOUR_MS) / span;
}

// The rate at every `stepMs` from the start to `to`, for the graph.
export function rateSeries(
  progress: Progress,
  to: number,
  windowMs: number,
  stepMs: number,
): { at: number; rate: number }[] {
  const series: { at: number; rate: number }[] = [];
  for (let at = progress.start.at + MIN_RATE_MS; at <= to; at += stepMs) {
    const rate = ratePerHour(progress, at, windowMs);
    if (rate !== null) series.push({ at, rate });
  }
  const rate = ratePerHour(progress, to, windowMs);
  if (rate !== null && series.at(-1)?.at !== to) series.push({ at: to, rate });
  return series;
}

// How long until the next level at `rate` EXP an hour; null without a rate.
export function msToLevel(progress: Progress, rate: number | null): number | null {
  if (rate === null || rate <= 0) return null;
  const left = Math.max(0, neededExp(progress) - progress.last.exp);
  return (left / rate) * HOUR_MS;
}

// One stay in one map. `map` is null until the minimap has been read.
export type MapSession = {
  map: MapReading | null;
  startedAt: number;
  progress: Progress | null; // null until the EXP bar has been read
};

// You left the session's map. For a while that's only a trip (to buy potions, to sell in the
// market): come back in time and the session goes on as if you'd stayed. Stay away and it ends
// where you left, and the map you're in now becomes the session.
export const AWAY_GRACE_MS = 5 * 60_000;

export type Away = {
  since: number; // when you left: the fade on the way out
  left: MapSession; // the session as it was when you left, to keep if you don't come back
  next: MapSession; // the map you're in now, from when you got there, in case you stay
};

export type Training = {
  // The session shown. While you're away it's still the one you left, and goes on gaining what
  // you gain, so coming back loses nothing.
  current: MapSession;
  // Earlier sessions of this run that gained EXP, the latest first. Ones that gained nothing
  // (a walk through town) aren't kept.
  earlier: MapSession[];
  // When the screen last faded, since the map was last read: a new map started then.
  fadedAt: number | null;
  away: Away | null;
};

export function startTraining(at: number): Training {
  return {
    current: { map: null, startedAt: at, progress: null },
    earlier: [],
    fadedAt: null,
    away: null,
  };
}

function withSample(session: MapSession, sample: ExpSample): MapSession {
  const progress = session.progress ? addSample(session.progress, sample) : startProgress(sample);
  return progress === session.progress ? session : { ...session, progress };
}

export function withExp(training: Training, sample: ExpSample): Training {
  const current = withSample(training.current, sample);
  if (current === training.current) return training;
  const { away } = training;
  return { ...training, current, away: away && { ...away, next: withSample(away.next, sample) } };
}

export function withFade(training: Training, at: number): Training {
  return training.fadedAt === null ? { ...training, fadedAt: at } : training;
}

function sameMap(a: MapReading, b: MapReading): boolean {
  return a.mapId !== null && b.mapId !== null ? a.mapId === b.mapId : a.name === b.name;
}

export function hasGain(session: MapSession): boolean {
  return (session.progress?.gained ?? 0) > 0 || (session.progress?.deaths ?? 0) > 0;
}

// A new session in `map` from `at`, carrying on from what the bar last showed.
function sessionFrom(from: MapSession, map: MapReading, at: number): MapSession {
  return { map, startedAt: at, progress: from.progress && restartProgress(from.progress, at) };
}

// `next` becomes the session; `ended` is kept among the earlier ones if it gained anything.
function moveOn(training: Training, ended: MapSession, next: MapSession): Training {
  return {
    current: next,
    earlier: hasGain(ended) ? [ended, ...training.earlier] : training.earlier,
    fadedAt: null,
    away: null,
  };
}

// A map reading. A session that didn't know its map yet takes it. Another map than the session's
// starts a trip away from it, or, from a session that gained nothing, simply the next session.
// The switch counts from where the screen faded.
export function withMap(training: Training, map: MapReading, at: number): Training {
  const { current, away } = training;
  const switchedAt = training.fadedAt ?? at;
  if (current.map === null) return { ...training, current: { ...current, map }, fadedAt: null };
  if (sameMap(current.map, map)) {
    // Back in time: the trip is forgotten.
    if (away) return { ...training, fadedAt: null, away: null };
    return training.fadedAt === null ? training : { ...training, fadedAt: null };
  }
  if (away) {
    // Still away. Another map than the last one is where the session would start now.
    if (away.next.map && sameMap(away.next.map, map)) {
      return training.fadedAt === null ? training : { ...training, fadedAt: null };
    }
    return {
      ...training,
      fadedAt: null,
      away: { ...away, next: sessionFrom(away.next, map, switchedAt) },
    };
  }
  const next = sessionFrom(current, map, switchedAt);
  if (!hasGain(current)) return moveOn(training, current, next);
  return { ...training, fadedAt: null, away: { since: switchedAt, left: current, next } };
}

// A saved session rebuilt from its readings: each one added again in order, as it was when it was
// read, so the figures and the graph come back as they were. Null with no readings.
export function savedSession(saved: SavedTraining): MapSession | null {
  const [first, ...rest] = saved.readings.map((r) => ({ ...r, at: r.at.getTime() }));
  if (!first) return null;
  return {
    map: saved.map,
    startedAt: saved.startedAt.getTime(),
    progress: rest.reduce(addSample, startProgress(first)),
  };
}

// Training that carries on the session saved last, when it ended less than the away grace ago:
// a reload (or the panel closed and opened again) is then only a short trip away. Its end counts
// as a fade, so the first map read decides as after any fade: the same map carries on, another
// is a trip away from when it ended. Null when there's nothing to carry on.
export function resumeTraining(saved: SavedTraining, now: number): Training | null {
  const endedAt = saved.endedAt.getTime();
  if (now - endedAt >= AWAY_GRACE_MS) return null;
  const current = savedSession(saved);
  if (!current) return null;
  return { current, earlier: [], fadedAt: endedAt, away: null };
}

// Ends a trip that has gone on too long: the session you left ends where you left it, and the
// map you're in is the session from when you got there. `force`: now, whatever the time, for when
// training stops while you're away.
export function settle(training: Training, at: number, force = false): Training {
  const { away } = training;
  if (!away || (!force && at - away.since < AWAY_GRACE_MS)) return training;
  return moveOn(training, away.left, away.next);
}
