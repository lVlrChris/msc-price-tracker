// What the Prices list says about how an item's price is moving, from its typical asking
// price on each of the last days (ItemSummary.trend, oldest first, null for a day with no
// listings).

// Two days only draw a line between two readings, which says little about a trend.
export const MIN_TREND_DAYS = 3;

// A change this small is noise, not a move: it's drawn flat.
const FLAT_PERCENT = 0.5;

export type Trend = {
  points: (number | null)[];
  percent: number; // first day with listings to the last, e.g. -4.2
  direction: 'up' | 'down' | 'flat';
};

// Null when there are too few days to call it a trend.
export function priceTrend(points: (number | null)[]): Trend | null {
  const known = points.filter((point) => point !== null);
  if (known.length < MIN_TREND_DAYS) return null;
  const first = known[0];
  const last = known[known.length - 1];
  const percent = ((last - first) / first) * 100;
  const direction = Math.abs(percent) < FLAT_PERCENT ? 'flat' : percent > 0 ? 'up' : 'down';
  return { points, percent, direction };
}

// "+1.1%", "-4.2%", or "0%" for a change too small to show.
export function formatPercent(percent: number): string {
  const rounded = Math.round(percent * 10) / 10;
  if (rounded === 0) return '0%';
  return `${rounded > 0 ? '+' : ''}${rounded}%`;
}
