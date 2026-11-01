const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumSignificantDigits: 3,
});

// Short prices for lists, the way players write them: 12,999 -> "13k", 1,450,000 -> "1.45m".
// Below 10,000 the exact number is short enough.
export function formatMesosShort(mesos: number): string {
  if (mesos < 10_000) return mesos.toLocaleString('en-US');
  return compact.format(mesos).toLowerCase();
}

// Exact prices, as the game shows them: 1450000 -> "1,450,000".
export function formatMesos(mesos: number): string {
  return mesos.toLocaleString('en-US');
}

// Compact form for tight columns: "now", "5m", "2h", "3d".
export function formatAgoShort(date: Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

// "just now", "5 min ago", "2h ago", "3d ago". `now` is a parameter so tests can fix it.
export function formatAgo(date: Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

// A calendar day for "last seen 22 Oct": day and short month, in the user's time zone.
export function formatDay(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
