import type { WatchlistEntry } from '../../shared/types';

// Is the cheapest listing this week at or below the target? False without a target or
// without a listing.
export function atOrBelowTarget(entry: WatchlistEntry): boolean {
  const { targetPrice, cheapest } = entry;
  return targetPrice !== null && cheapest !== null && cheapest.unitPrice <= targetPrice;
}

// The Watchlist's order: items you could buy at your price now first, then the rest by
// when a listing was last seen (newest first, never seen last), and by name on a tie.
// Returns a new array; the one passed in stays as it was.
export function orderWatchlist(entries: WatchlistEntry[]): WatchlistEntry[] {
  return entries.toSorted(
    (a, b) =>
      // true - false is 1: the one at target sorts first. 0 when both or neither are.
      Number(atOrBelowTarget(b)) - Number(atOrBelowTarget(a)) ||
      // Newest first; never seen counts as time 0 (1970), so it sorts last.
      seenTime(b) - seenTime(a) ||
      a.name.localeCompare(b.name),
  );
}

function seenTime(entry: WatchlistEntry): number {
  return entry.asking.lastSeen?.getTime() ?? 0;
}
