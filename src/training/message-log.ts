import { MAX_LINES, type MessageLine } from './message-reading.ts';

// Which messages are new since the last look. The game stacks them, six at most: a new one comes in
// at the bottom (row 0), moves the others up and pushes the oldest out. The same words often come
// again and again ("+12", "+4", "+12", "+4"), so the text alone can't tell how far the stack has
// moved. Fading can: a new line is bright, and the others are a little fainter than they were.

type Known = {
  line: MessageLine | null; // null: couldn't be read yet
  seenAt: number;
};

// A line that hasn't been read for this long has faded, or the next ones pushed it out.
const FORGET_MS = 3000;
// Lines fade faster the busier it is, from 0.17 to 0.67 of their opacity a second, but all of them
// by the same amount at once, within this (measured on a training run, 2026-12-16).
const FASTEST_PER_S = 0.75;
const SAME_DROP = 0.03;
// Below this they slow down, by up to a half.
const SLOWER_BELOW = 0.6;
// A line above this is never missed for long, so one that's gone now speaks against a match.
const CLEAR = 0.6;

// Every new line counts against a match a little: with nothing else to go by, nothing is new.
const NEW_LINE = 0.5;

// A name that isn't on the item list is spelled a little differently each time.
const sameLine = (a: MessageLine, b: MessageLine) =>
  a.text === b.text ||
  (!a.listed && !b.listed && a.kind === b.kind && a.amount === b.amount && a.tab === b.tab);

const median = (numbers: number[]) =>
  numbers.toSorted((a, b) => a - b)[Math.floor((numbers.length - 1) / 2)];

// What speaks against the stack having moved up by `moved` rows since the last look.
function objections(
  known: Known[],
  lines: MessageLine[],
  moved: number,
  at: number,
  lastLook: number,
): number {
  const mostFaded = (since: number) => 0.05 + (FASTEST_PER_S * (at - since)) / 1000;
  let total = 0;
  const drops: { from: number; drop: number; most: number }[] = [];
  for (const line of lines) {
    if (line.row < moved) {
      // New since the last look, so it can't have faded for longer than that.
      total += NEW_LINE + (line.opacity < 1 - mostFaded(lastLook) ? 3 : 0);
      continue;
    }
    const before = known[line.row - moved];
    if (!before) total += 3;
    else if (!before.line) total += 1;
    else if (!sameLine(before.line, line)) total += 10;
    else {
      const from = before.line.opacity;
      drops.push({ from, drop: from - line.opacity, most: mostFaded(before.seenAt) });
    }
  }
  if (drops.length > 0) {
    const common = Math.max(0, median(drops.map(({ drop }) => drop)));
    for (const { from, drop, most } of drops) {
      const least = from < SLOWER_BELOW ? common / 2 : common;
      const off = Math.max(drop - Math.min(common, most), least - drop, 0);
      total += Math.min(5, (off / SAME_DROP) ** 2);
    }
  }
  known.forEach((before, row) => {
    if (!before.line || row + moved >= MAX_LINES) return;
    const faintest = before.line.opacity - mostFaded(before.seenAt);
    if (faintest >= CLEAR && !lines.some((line) => line.row === row + moved)) total += 2;
  });
  return total;
}

export type MessageLog = {
  // The lines of this look that weren't there before, oldest first.
  add: (lines: MessageLine[], at: number) => MessageLine[];
};

export function createMessageLog(): MessageLog {
  let known: Known[] = []; // by row
  let lastLook = -Infinity;

  return {
    add(lines, at) {
      while (known.length > 0 && at - known[known.length - 1].seenAt > FORGET_MS) known.pop();

      const rows = Math.max(0, ...lines.map((line) => line.row + 1));
      let moved = 0;
      let fewest = Infinity;
      for (let candidate = 0; candidate <= rows; candidate++) {
        const count = objections(known, lines, candidate, at, lastLook);
        if (count < fewest) {
          fewest = count;
          moved = candidate;
        }
      }

      const fresh: MessageLine[] = [];
      const next: Known[] = [];
      for (let row = 0; row < Math.min(MAX_LINES, Math.max(rows, known.length + moved)); row++) {
        const before = row < moved ? undefined : known[row - moved];
        const line = lines.find((l) => l.row === row);
        if (line) {
          // Also one that was there but couldn't be read until now.
          if (!before?.line) fresh.push(line);
          next.push({ line, seenAt: at });
        } else {
          next.push(before ?? { line: null, seenAt: at });
        }
      }
      known = next;
      lastLook = at;
      return fresh.reverse();
    },
  };
}
