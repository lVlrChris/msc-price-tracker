// When the New Year's scene shows. It comes and goes by the date, like a
// seasonal event in the game, so there is nothing to switch on.

export type Season = {
  year: number; // the one about to begin, or just begun
  arrived: boolean;
};

const FIRST_DAY = 27; // of December
const LAST_DAY = 3; // of January

export function newYearSeason(now: Date): Season | null {
  const month = now.getMonth();
  const day = now.getDate();
  if (month === 11 && day >= FIRST_DAY) return { year: now.getFullYear() + 1, arrived: false };
  if (month === 0 && day <= LAST_DAY) return { year: now.getFullYear(), arrived: true };
  return null;
}

// Milliseconds until the next minute starts: when midnight can pass, and the season start or end,
// while the app stays open.
export const nextTick = (now: Date): number => 60_000 - (now.getTime() % 60_000);

// Both remember a year, so next New Year starts fresh.
const HIDDEN_KEY = 'new-year-hidden';
const GREETED_KEY = 'new-year-greeted';

export const loadHidden = (year: number) => localStorage.getItem(HIDDEN_KEY) === String(year);
export const saveHidden = (year: number) => localStorage.setItem(HIDDEN_KEY, String(year));
export const loadGreeted = (year: number) => localStorage.getItem(GREETED_KEY) === String(year);
export const saveGreeted = (year: number) => localStorage.setItem(GREETED_KEY, String(year));
