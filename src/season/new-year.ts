const FIRST_DAY = 27; // of December
const LAST_DAY = 3; // of January

export function isNewYear(now: Date): boolean {
  const month = now.getMonth();
  const day = now.getDate();
  return (month === 11 && day >= FIRST_DAY) || (month === 0 && day <= LAST_DAY);
}
