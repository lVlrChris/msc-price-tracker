import type { ExpSample, Progress } from './training';

// What the last hour did to the level bar, across map changes: a session's own figures start again
// in every map. Pure, so it's unit-tested; training.ts feeds it every reading. It's an hour on the
// clock, so a break makes it show less.

const HOUR_MS = 3_600_000;
// The bar moves with every kill; one mark in this time is enough to know where it was an hour ago.
const MARK_MS = 10_000;

export type HourLog = {
  // Where the bar was, oldest first, since the last level-up: one from an hour ago or longer at most.
  marks: { at: number; percent: number }[];
  levelUps: number[]; // when
  deaths: number[];
};

export const startHour = ({ at, percent }: ExpSample): HourLog => ({
  marks: [{ at, percent }],
  levelUps: [],
  deaths: [],
});

// Adds a reading, from the progress before and after it: that tells a level-up from a death.
export function addToHour(hour: HourLog, before: Progress, after: Progress): HourLog {
  const { at, percent } = after.last;
  const recent = (moments: number[]) => moments.filter((moment) => moment > at - HOUR_MS);
  const levelUps = recent(hour.levelUps);
  const deaths = recent(hour.deaths);
  // The new level's bar started at 0.
  if (after.levels > before.levels) {
    return { marks: [{ at, percent: 0 }], levelUps: [...levelUps, at], deaths };
  }
  if (after.deaths > before.deaths) deaths.push(at);

  const { marks } = hour;
  const isDue = at - marks[marks.length - 1].at >= MARK_MS;
  return { marks: isDue ? [...dropOld(marks, at), { at, percent }] : marks, levelUps, deaths };
}

// Without the marks before the last one that's at least an hour old.
function dropOld(marks: HourLog['marks'], at: number): HourLog['marks'] {
  const first = marks.findLastIndex((mark) => mark.at <= at - HOUR_MS);
  return first > 0 ? marks.slice(first) : marks;
}

export type LastHour = {
  gained: number; // in percent of the level: below 0 when deaths cost more
  // How long that took, when it's known for less than an hour; null for the whole hour.
  over: number | null;
  levelUps: number;
  levelledAt: number | null; // the last one
  deaths: number;
};

// The hour before `now`, with the bar at `percent`.
export function lastHour(hour: HourLog, percent: number, now: number): LastHour {
  const from = now - HOUR_MS;
  const levelUps = hour.levelUps.filter((at) => at > from);
  const start = hour.marks.findLast((mark) => mark.at <= from) ?? hour.marks[0];
  return {
    gained: percent - start.percent,
    over: start.at > from ? now - start.at : null,
    levelUps: levelUps.length,
    levelledAt: levelUps.at(-1) ?? null,
    deaths: hour.deaths.filter((at) => at > from).length,
  };
}
