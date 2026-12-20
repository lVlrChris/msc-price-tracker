import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serverAddress, SyncClient, Unreachable } from './client.js';
import { linkFile, type Link } from './link.js';

// The loop itself is tested together with the real service: server/test/devices.test.ts.

describe('serverAddress', () => {
  it.each([
    ['sync.example.com', 'https://sync.example.com'],
    [' https://sync.example.com/ ', 'https://sync.example.com'],
    ['sync.example.com:8443/some/page', 'https://sync.example.com:8443'],
    ['http://localhost:8080', 'http://localhost:8080'],
  ])('reads %s', (typed, address) => expect(serverAddress(typed)).toBe(address));

  it.each(['', 'not an address', 'http://sync.example.com', 'file:///c:/x'])(
    'refuses %s',
    (typed) => expect(() => serverAddress(typed)).toThrow(),
  );
});

describe('SyncClient', () => {
  const client = (response: Response) =>
    new SyncClient('https://sync.test', 'key', { fetch: async () => response });

  it("takes a proxy's error page for a server that isn't there", async () => {
    await expect(client(new Response('404 page not found', { status: 404 })).devices())
      .rejects //
      .toThrow(Unreachable);
    await expect(client(new Response('<html>', { status: 200 })).devices())
      .rejects //
      .toThrow(Unreachable);
    await expect(client(Response.json({}, { status: 502 })).devices())
      .rejects //
      .toThrow(Unreachable);
  });

  it('passes on why the service refused', async () => {
    const refusal = Response.json({ error: 'not-paired', message: 'No.' }, { status: 401 });
    await expect(client(refusal).devices()).rejects.toMatchObject({ reason: 'not-paired' });
  });
});

describe('linkFile', () => {
  let folder: string;
  beforeEach(() => (folder = mkdtempSync(path.join(tmpdir(), 'sync-link-'))));
  afterEach(() => rmSync(folder, { recursive: true }));

  const backwards = (text: string) => [...text].reverse().join('');
  const vault = {
    encryptStringAsync: async (text: string) => Buffer.from(backwards(text)),
    decryptStringAsync: async (encrypted: Buffer) => ({ result: backwards(encrypted.toString()) }),
  };
  const link: Link = {
    ...{ address: 'https://sync.test', deviceId: 'd', deviceName: 'PC' },
    ...{ key: 'a-secret-key', serverId: 's', syncedAt: null },
  };

  it('keeps the connection, with its key encrypted', async () => {
    const file = path.join(folder, 'sync.json');
    const links = linkFile(file, vault);
    expect(await links.load()).toBeNull();
    await links.save(link);
    expect(await links.load()).toEqual(link);
    expect(readFileSync(file, 'utf8')).not.toContain(link.key);
    links.clear();
    expect(await links.load()).toBeNull();
  });

  it('takes a damaged file for no connection', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const file = path.join(folder, 'sync.json');
    writeFileSync(file, '{"address":');
    expect(await linkFile(file, vault).load()).toBeNull();
    vi.restoreAllMocks();
  });
});
