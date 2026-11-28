// Made once and reused: making an Intl formatter is slow, using one is quick, and a card
// formats a price for each of its hundreds of listings.
// (`n.toLocaleString('en-US')` makes a new `Intl.NumberFormat('en-US')` on every call.)
const whole = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumSignificantDigits: 3,
});

// Short prices for lists, the way players write them: 12,999 -> "13k", 1,450,000 -> "1.45m".
// Below 10,000 the exact number is short enough.
export function formatMesosShort(mesos: number): string {
  if (mesos < 10_000) return whole.format(mesos);
  return compact.format(mesos).toLowerCase();
}

// A price each, ready to show: whole mesos, except below 10, where a stack can make it a
// fraction (1,000 arrows for 888 mesos are 0.89 each), so two decimals are kept.
export function roundMesos(mesos: number): number {
  return mesos >= 10 ? Math.round(mesos) : Math.round(mesos * 100) / 100;
}

// Exact prices, as the game shows them: 1450000 -> "1,450,000".
export function formatMesos(mesos: number): string {
  return whole.format(mesos);
}

// EXP, exact ("412,300") or short like a price ("412k", "1.45m").
export function formatExp(exp: number): string {
  return whole.format(Math.round(exp));
}

export function formatExpShort(exp: number): string {
  return formatMesosShort(Math.round(exp));
}

// A length of time as a clock: "4:07", "23:41", "1:05:12".
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

// A time of day, to the minute: "14:02".
export function formatClockTime(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// A length of time in words, rounded: "8 min", "1 h 20 min".
export function formatDurationWords(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

// Where a shop stands, as far as it's known: "Free Market <7> · Ch. 18", or either half
// alone. Null when neither is known. A non-breaking space keeps "Ch. 18" on one line.
export function formatPlace(mapName: string | null, channel: number | null): string | null {
  const parts = [mapName, channel === null ? null : `Ch.\u00a0${channel}`].filter((part) => part);
  return parts.length > 0 ? parts.join(' · ') : null;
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

// The most a typed price can be: the game's price box takes ten digits. Sellers do ask
// 8,888,888,888 for a row they never want sold, so it keeps their shop open.
export const MAX_MESOS = 9_999_999_999;

// A price as players type it: "1300000", "1,300,000", "1.3m", ".5m", "300k", "2b". Null when
// it isn't one, or isn't a whole number of mesos from 1 to MAX_MESOS: prices are stored
// whole, and rounding "1.2345k" quietly would keep a price nobody typed.
export function parseMesos(text: string): number | null {
  // Commas and spaces go first ("1,300,000", " 2 b "), so the pattern only sees digits,
  // one optional decimal point and the suffix.
  const match = /^(\d*\.?\d+)([kmb]?)$/.exec(text.toLowerCase().replace(/[,\s]/g, ''));
  if (!match) return null;
  const scale = { '': 1, k: 1e3, m: 1e6, b: 1e9 }[match[2] as '' | 'k' | 'm' | 'b'];
  // "1.1" times a million is 1100000.0000000002: round off that float noise, then check
  // the result really is whole.
  const value = Number(match[1]) * scale;
  const whole = Math.round(value);
  if (Math.abs(value - whole) > 1e-6) return null;
  return whole >= 1 && whole <= MAX_MESOS ? whole : null;
}
