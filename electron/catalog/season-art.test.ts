import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSeasonArt, seasonArtFromUrl } from './season-art.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

describe('seasonArtFromUrl', () => {
  it.each(['firework-0-0', 'firework-3-10', 'firework-4-8'])('knows %s', (name) => {
    expect(seasonArtFromUrl(`item-icon://season/${name}`)).toBe(name);
  });

  it.each([
    'item-icon://season/firework-5-0',
    'item-icon://season/firework-4-9',
    'item-icon://season/firework-0-05',
    'item-icon://season/../firework-0-0',
    'item-icon://season/firework-0-0/x',
    'item-icon://item/2000000',
  ])('turns away %s', (url) => {
    expect(seasonArtFromUrl(url)).toBeNull();
  });
});

describe('createSeasonArt', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'season-'));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("takes a frame's PNG out of its JSON, and asks for it once", async () => {
    const fetchArt = vi.fn(async (_url: string) =>
      Response.json({ value: PNG.toString('base64') }),
    );
    const art = createSeasonArt(dir, fetchArt as unknown as typeof fetch);
    expect(await art.get('firework-2-7')).toEqual(PNG);
    expect(await art.get('firework-2-7')).toEqual(PNG);
    expect(fetchArt).toHaveBeenCalledTimes(1);
    expect(fetchArt.mock.calls[0][0]).toBe(
      'https://maplestory.io/api/wz/MCW/1/Map/MapHelper.img/weather/squib/squib2/7',
    );
  });

  it.each([
    ['an error', () => new Response('', { status: 404 })],
    ['something that is no picture', () => Response.json({ value: 'aGVsbG8=' })],
  ])("keeps nothing after %s, so it's asked for again", async (_, answer) => {
    const art = createSeasonArt(dir, (async () => answer()) as typeof fetch);
    expect(await art.get('firework-0-0')).toBeNull();
    expect(await fs.readdir(dir)).toEqual([]);
  });
});
