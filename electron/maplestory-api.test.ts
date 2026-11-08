import { describe, expect, it, vi } from 'vitest';
import {
  createPoliteFetch,
  DEFAULT_PAUSE_MS,
  retryAfterMs,
  SlowDown,
  type Clock,
} from './maplestory-api.js';

// A pretend clock: sleeping moves time forward at once, so a 60-second wait costs nothing.
function fakeClock() {
  let time = 1_000_000;
  const clock: Clock = {
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
  };
  return { clock, advance: (ms: number) => (time += ms) };
}

const ok = () => new Response('{}', { status: 200 });
const tooMany = (retryAfter?: string) =>
  new Response('', { status: 429, headers: retryAfter ? { 'Retry-After': retryAfter } : {} });

describe('createPoliteFetch', () => {
  // The lesson's exercise: after a 429, the next asks fail without knocking again.
  it('stops asking after "too many requests", until the wait is over', async () => {
    const { clock, advance } = fakeClock();
    const fakeFetch = vi.fn(async () => tooMany('60'));
    const polite = createPoliteFetch(fakeFetch as typeof fetch, clock, 0);

    for (const id of [1, 2, 3]) {
      await expect(polite(`https://maplestory.io/item/${id}/icon`)).rejects.toThrow(SlowDown);
    }
    expect(fakeFetch).toHaveBeenCalledTimes(1);

    advance(60_000);
    await expect(polite('https://maplestory.io/item/4/icon')).rejects.toThrow(SlowDown);
    expect(fakeFetch).toHaveBeenCalledTimes(2);
  });

  it('waits 10 minutes when the site gives no Retry-After', async () => {
    const { clock, advance } = fakeClock();
    const fakeFetch = vi.fn(async () => tooMany());
    const polite = createPoliteFetch(fakeFetch as typeof fetch, clock, 0);
    await expect(polite('a')).rejects.toThrow(SlowDown);

    advance(DEFAULT_PAUSE_MS - 1);
    await expect(polite('b')).rejects.toThrow(SlowDown);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
  });

  it.each([403, 503])('stops on HTTP %i too', async (status) => {
    const { clock } = fakeClock();
    const fakeFetch = vi.fn(async () => new Response('', { status }));
    const polite = createPoliteFetch(fakeFetch as typeof fetch, clock, 0);
    await expect(polite('a')).rejects.toThrow(SlowDown);
    await expect(polite('b')).rejects.toThrow(SlowDown);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
  });

  it('passes a 404 back: that is an answer, not a slow-down', async () => {
    const { clock } = fakeClock();
    const fakeFetch = vi.fn(async () => new Response('', { status: 404 }));
    const polite = createPoliteFetch(fakeFetch as typeof fetch, clock, 0);
    expect((await polite('a')).status).toBe(404);
    expect((await polite('b')).status).toBe(404);
  });

  it('spaces requests out, even when they are all sent at once', async () => {
    // A clock that stands still and writes down every wait it's asked for.
    const waits: number[] = [];
    const clock: Clock = { now: () => 1_000_000, sleep: async (ms) => void waits.push(ms) };
    const fakeFetch = vi.fn(async () => ok());
    const polite = createPoliteFetch(fakeFetch as typeof fetch, clock, 200);
    await Promise.all([polite('a'), polite('b'), polite('c')]);
    expect(waits).toEqual([200, 400]); // the first goes at once, then one gap apart
    expect(fakeFetch).toHaveBeenCalledTimes(3);
  });

  it('says who is asking', async () => {
    const { clock } = fakeClock();
    const fakeFetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ok());
    const polite = createPoliteFetch(fakeFetch as typeof fetch, clock, 0);
    await polite('a');
    const headers = new Headers(fakeFetch.mock.calls[0][1]?.headers);
    expect(headers.get('User-Agent')).toMatch(/ms-price-tracker/);
  });
});

describe('retryAfterMs', () => {
  const now = Date.parse('2026-11-08T12:00:00Z');

  it('reads seconds', () => {
    expect(retryAfterMs('120', now)).toBe(120_000);
  });

  it('reads an HTTP date', () => {
    expect(retryAfterMs('Sun, 08 Nov 2026 12:05:00 GMT', now)).toBe(300_000);
  });

  it.each([null, '', 'soon'])('is null for %j', (header) => {
    expect(retryAfterMs(header, now)).toBeNull();
  });
});
