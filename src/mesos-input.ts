// The most a target can be: target_price is a Postgres integer (MAX_MESOS in
// electron/watchlist.ts, which checks it again).
export const MAX_TARGET = 2_147_483_647;

const SUFFIXES: Record<string, number> = { '': 1, k: 1_000, m: 1_000_000, b: 1_000_000_000 };

// A price typed the way players write it: "800", "1,500", "10k", "1.5m", "2b". Null when it
// isn't one, or isn't a whole number of mesos from 1 to MAX_TARGET: targets are stored
// whole, and rounding "1.2345k" quietly would save a price you didn't type.
export function parseMesos(text: string): number | null {
  // Commas and spaces go first ("1,500", "1.25 m"), so the pattern only sees digits,
  // one optional decimal point and the suffix.
  const match = /^(\d+(?:\.\d+)?)([kmb]?)$/.exec(text.toLowerCase().replace(/[,\s]/g, ''));
  if (!match) return null;
  // Multiplying "1.1" by 1,000,000 gives 1100000.0000000002; round off that float noise,
  // then check the result really is whole.
  const value = Number(match[1]) * SUFFIXES[match[2]];
  const whole = Math.round(value);
  if (Math.abs(value - whole) > 1e-6) return null;
  return whole >= 1 && whole <= MAX_TARGET ? whole : null;
}
