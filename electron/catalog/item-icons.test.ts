import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIconStore, fetchMissingIcons, iconIdFromUrl } from './item-icons.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

function pngResponse() {
  return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
}

describe('iconIdFromUrl', () => {
  it('reads the item id from an icon URL', () => {
    expect(iconIdFromUrl('item-icon://item/2000000')).toBe(2000000);
  });

  it('rejects anything that is not just a number', () => {
    expect(iconIdFromUrl('item-icon://item/../secret')).toBeNull();
    expect(iconIdFromUrl('item-icon://item/2000000/x')).toBeNull();
    expect(iconIdFromUrl('item-icon://0.30.132.128/')).toBeNull();
    expect(iconIdFromUrl('https://item/2000000')).toBeNull();
  });
});

describe('fetchMissingIcons', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'icons-'));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('downloads only the icons that are not cached, and counts them', async () => {
    await fs.writeFile(path.join(dir, '1.png'), PNG);
    const fetchIcon = vi.fn(async () => pngResponse());
    const store = createIconStore(dir, fetchIcon as typeof fetch);
    expect(await fetchMissingIcons(store, dir, [1, 2, 3])).toBe(2);
    expect(fetchIcon).toHaveBeenCalledTimes(2);
    expect(await fs.readFile(path.join(dir, '3.png'))).toEqual(PNG);
  });

  it("doesn't count icons maplestory.io doesn't have", async () => {
    const fetchIcon = vi.fn(async () => new Response('', { status: 404 }));
    const store = createIconStore(dir, fetchIcon as typeof fetch);
    expect(await fetchMissingIcons(store, dir, [5, 6])).toBe(0);
  });

  it("doesn't ask again on the next start for an icon that doesn't exist", async () => {
    const fetchIcon = vi.fn(async () => new Response('', { status: 404 }));
    await fetchMissingIcons(createIconStore(dir, fetchIcon as typeof fetch), dir, [5]);
    const nextStart = createIconStore(dir, fetchIcon as typeof fetch);
    expect(await fetchMissingIcons(nextStart, dir, [5])).toBe(0);
    expect(await nextStart.getIcon(5)).toBeNull();
    expect(fetchIcon).toHaveBeenCalledTimes(1);
  });
});

describe('createIconStore', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'icons-'));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('downloads an icon once, then serves it from the cache', async () => {
    const fetchIcon = vi.fn(async () => pngResponse());
    const store = createIconStore(dir, fetchIcon as typeof fetch);
    expect(await store.getIcon(2000000)).toEqual(PNG);
    expect(await fs.readFile(path.join(dir, '2000000.png'))).toEqual(PNG);

    const fresh = createIconStore(dir, fetchIcon as typeof fetch); // e.g. after a restart
    expect(await fresh.getIcon(2000000)).toEqual(PNG);
    expect(fetchIcon).toHaveBeenCalledTimes(1);
  });

  it('shares one download between requests for the same icon', async () => {
    const fetchIcon = vi.fn(async () => pngResponse());
    const store = createIconStore(dir, fetchIcon as typeof fetch);
    await Promise.all([store.getIcon(1), store.getIcon(1), store.getIcon(1)]);
    expect(fetchIcon).toHaveBeenCalledTimes(1);
  });

  it('remembers icons that do not exist', async () => {
    const fetchIcon = vi.fn(
      async () => new Response('Item does not have an icon', { status: 404 }),
    );
    const store = createIconStore(dir, fetchIcon as typeof fetch);
    expect(await store.getIcon(99999999)).toBeNull();
    expect(await store.getIcon(99999999)).toBeNull();
    expect(fetchIcon).toHaveBeenCalledTimes(1);
  });

  it('does not cache anything that is not a PNG', async () => {
    const fetchIcon = vi.fn(
      async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    const store = createIconStore(dir, fetchIcon as typeof fetch);
    expect(await store.getIcon(5)).toBeNull();
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it('runs at most four downloads at a time', async () => {
    let running = 0;
    let most = 0;
    const fetchIcon = vi.fn(async () => {
      running++;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return pngResponse();
    });
    const store = createIconStore(dir, fetchIcon as typeof fetch);
    await Promise.all(Array.from({ length: 10 }, (_, i) => store.getIcon(i + 1)));
    expect(fetchIcon).toHaveBeenCalledTimes(10);
    expect(most).toBe(4);
  });
});
