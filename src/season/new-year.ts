// When the New Year's scene shows, and what its sign says. It comes and goes by the date, like a
// seasonal event in the game, so there is nothing to switch on.

export type Season = {
  year: number; // the year being counted down to, or just begun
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

// Days until the last one, then a clock: "2027 in 4 days", "2027 in 03:12:45", "Happy 2027!".
export function signText({ year, arrived }: Season, now: Date): string {
  if (arrived) return `Happy ${year}!`;
  const days = 32 - now.getDate();
  if (days > 1) return `${year} in ${days} days`;
  const left = Math.ceil((new Date(year, 0, 1).getTime() - now.getTime()) / 1000);
  const clock = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60];
  return `${year} in ${clock.map((n) => String(n).padStart(2, '0')).join(':')}`;
}

// Milliseconds until the sign may say something else: each second on the last day of the year,
// each minute otherwise (which also notices the season starting while the app stays open).
export function nextTick(now: Date): number {
  const lastDay = now.getMonth() === 11 && now.getDate() === 31;
  const step = lastDay ? 1000 : 60_000;
  return step - (now.getTime() % step);
}

// Both remember a year, so next New Year starts fresh.
const HIDDEN_KEY = 'new-year-hidden';
const GREETED_KEY = 'new-year-greeted';

export const loadHidden = (year: number) => localStorage.getItem(HIDDEN_KEY) === String(year);
export const saveHidden = (year: number) => localStorage.setItem(HIDDEN_KEY, String(year));
export const loadGreeted = (year: number) => localStorage.getItem(GREETED_KEY) === String(year);
export const saveGreeted = (year: number) => localStorage.setItem(GREETED_KEY, String(year));
