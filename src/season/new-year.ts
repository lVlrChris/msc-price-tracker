export type Season = {
  year: number; // the one about to begin, or just begun
  arrived: boolean;
};

const FIRST_DAY = 27; // of December: time to download the pictures before midnight
const LAST_DAY = 3; // of January: later than this, the first visit gets no fireworks

export function newYearSeason(now: Date): Season | null {
  const month = now.getMonth();
  const day = now.getDate();
  if (month === 11 && day >= FIRST_DAY) return { year: now.getFullYear() + 1, arrived: false };
  if (month === 0 && day <= LAST_DAY) return { year: now.getFullYear(), arrived: true };
  return null;
}

// Milliseconds until the next minute starts: when midnight can pass while the app stays open.
export const nextTick = (now: Date): number => 60_000 - (now.getTime() % 60_000);

// Remembers the year, so each one is greeted once.
const GREETED_KEY = 'new-year-greeted';

export const loadGreeted = (year: number) => localStorage.getItem(GREETED_KEY) === String(year);
export const saveGreeted = (year: number) => localStorage.setItem(GREETED_KEY, String(year));
