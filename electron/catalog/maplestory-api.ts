// Every request to maplestory.io goes through here: the item list, item details (NPC prices),
// icons and the map list. A fresh install asks for about 10,000 things, and maplestory.io is
// behind Cloudflare, which blocks an address that asks too fast. So requests are spaced out,
// whoever sends them, and when the site says to slow down, nothing is sent until it allows.

// At most 5 requests a second from the whole app: a fresh install's ~10,000 take about half an
// hour, in the background, once. maplestory.io publishes no limit, so this stays well clear.
export const GAP_MS = 200;
// How long to stay away when the site says "too many" without saying how long.
export const DEFAULT_PAUSE_MS = 10 * 60 * 1000;
// 429: too many requests. 503: overloaded. 403: Cloudflare blocking us. All mean "stop".
const STOP_STATUSES = [403, 429, 503];

const USER_AGENT = 'ms-price-tracker (personal price tracker)';

// Thrown instead of sending a request while maplestory.io wants us to wait. Background
// downloads stop on it and try again at the next start.
export class SlowDown extends Error {
  constructor(readonly until: number) {
    super(
      `maplestory.io asked to slow down; not asking again until ${new Date(until).toISOString()}`,
    );
    this.name = 'SlowDown';
  }
}

// The clock, passed in so a test can pretend time passes (see the V7 lesson).
export type Clock = { now: () => number; sleep: (ms: number) => Promise<void> };

const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

// "Retry-After: 120" (seconds) or an HTTP date. Null when it's missing or unreadable.
export function retryAfterMs(header: string | null, now: number): number | null {
  if (header === null || header.trim() === '') return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

export function createPoliteFetch(
  fetchFn: typeof fetch = fetch,
  clock: Clock = realClock,
  gapMs = GAP_MS,
): typeof fetch {
  let nextStart = 0; // when the next request may go out
  let pausedUntil = 0; // nothing goes out before this

  const checkPause = () => {
    if (clock.now() < pausedUntil) throw new SlowDown(pausedUntil);
  };

  return async (input, init) => {
    checkPause();
    // Take the next free start time, so requests from every caller go out one gap apart.
    const now = clock.now();
    const start = Math.max(now, nextStart);
    nextStart = start + gapMs;
    if (start > now) await clock.sleep(start - now);
    checkPause(); // another request may have been told to slow down while this one waited

    const headers = new Headers(init?.headers);
    if (!headers.has('User-Agent')) headers.set('User-Agent', USER_AGENT);
    const response = await fetchFn(input, { ...init, headers });
    if (STOP_STATUSES.includes(response.status)) {
      const wait = retryAfterMs(response.headers.get('Retry-After'), clock.now());
      pausedUntil = clock.now() + (wait ?? DEFAULT_PAUSE_MS);
      throw new SlowDown(pausedUntil);
    }
    return response;
  };
}

// The app's one gate: everything that talks to maplestory.io shares it.
export const mapleFetch = createPoliteFetch();
