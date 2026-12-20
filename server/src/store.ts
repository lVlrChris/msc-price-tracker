import { randomUUID } from 'node:crypto';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { PushResult, SyncDevice, SyncEnvelope } from '../../shared/sync.js';
import { hash, newKey, newPairCode, readPairCode } from './keys.ts';

// Everything the service keeps, in one SQLite file. Node's own SQLite runs each call to the end
// before anything else happens, so requests never get in between each other's reads and writes.

const PAIR_CODE_MS = 10 * 60_000;
const SEEN_EVERY_MS = 60_000;
// A page of changes ends at whichever comes first.
const PAGE_DOCUMENTS = 500;
const PAGE_CHARACTERS = 4_000_000;

export type Device = { id: string; spaceId: number };
export type NewDevice = { deviceId: string; key: string };

// Each entry brings the file one version further; the version is SQLite's own user_version. Never
// change an entry that has been released: add one.
const MIGRATIONS = [
  `CREATE TABLE server (id TEXT NOT NULL);

   -- One person's devices and documents. last_change numbers every stored change, so a device can
   -- ask for what came after the last one it read.
   CREATE TABLE spaces (
     id INTEGER PRIMARY KEY,
     last_change INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL
   ) STRICT;

   CREATE TABLE devices (
     id TEXT PRIMARY KEY,
     space_id INTEGER NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     key_hash TEXT NOT NULL UNIQUE,
     added_at INTEGER NOT NULL,
     last_seen_at INTEGER NOT NULL
   ) STRICT;
   CREATE INDEX devices_space ON devices (space_id);

   -- At most one per device: the code it's showing now.
   CREATE TABLE pair_codes (
     device_id TEXT PRIMARY KEY REFERENCES devices (id) ON DELETE CASCADE,
     code_hash TEXT NOT NULL UNIQUE,
     expires_at INTEGER NOT NULL
   ) STRICT;

   -- The latest version of each document. body is JSON as it came, or null when it was deleted: the
   -- row stays, so devices that were away hear of it.
   CREATE TABLE documents (
     space_id INTEGER NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
     kind TEXT NOT NULL,
     key TEXT NOT NULL,
     change INTEGER NOT NULL,
     format INTEGER NOT NULL,
     changed_at INTEGER NOT NULL,
     body TEXT,
     PRIMARY KEY (space_id, kind, key)
   ) STRICT;
   CREATE UNIQUE INDEX documents_changes ON documents (space_id, kind, change);`,
];

export class Store {
  private readonly db: DatabaseSync;
  private readonly now: () => number;

  // `now` is for the tests.
  constructor(file: string, now: () => number = Date.now) {
    this.db = new DatabaseSync(file);
    this.now = now;
    // WAL writes changes to a file beside the database first, which survives a crash; FULL waits
    // until they're really on the disk before a device hears they're stored.
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON');
    this.migrate();
  }

  close(): void {
    this.db.close();
  }

  private migrate(): void {
    const version = this.one<{ user_version: number }>('PRAGMA user_version')!.user_version;
    if (version > MIGRATIONS.length) {
      throw new Error(
        `The database is version ${version}; this service knows ${MIGRATIONS.length}.`,
      );
    }
    MIGRATIONS.slice(version).forEach((sql, index) => {
      this.transaction(() => {
        this.db.exec(sql);
        this.db.exec(`PRAGMA user_version = ${version + index + 1}`);
      });
    });
    if (!this.one('SELECT id FROM server')) this.run('INSERT INTO server VALUES (?)', randomUUID());
  }

  // This server's id, so a device notices when it talks to another one.
  serverId(): string {
    return this.one<{ id: string }>('SELECT id FROM server')!.id;
  }

  createSpace(deviceName: string): NewDevice {
    return this.transaction(() => {
      const { lastInsertRowid } = this.run(
        'INSERT INTO spaces (created_at) VALUES (?)',
        this.now(),
      );
      return this.addDevice(Number(lastInsertRowid), deviceName);
    });
  }

  private addDevice(spaceId: number, name: string): NewDevice {
    const deviceId = randomUUID();
    const key = newKey();
    this.run(
      `INSERT INTO devices (id, space_id, name, key_hash, added_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      ...[deviceId, spaceId, name, hash(key), this.now(), this.now()],
    );
    return { deviceId, key };
  }

  // The code another device trades for a key of its own.
  createPairCode(device: Device): { code: string; expiresAt: number } {
    const code = newPairCode();
    const expiresAt = this.now() + PAIR_CODE_MS;
    this.run(
      'INSERT OR REPLACE INTO pair_codes (device_id, code_hash, expires_at) VALUES (?, ?, ?)',
      ...[device.id, hash(readPairCode(code)), expiresAt],
    );
    return { code, expiresAt };
  }

  // Null when the code is wrong, used or too old.
  pair(code: string, deviceName: string): NewDevice | null {
    return this.transaction(() => {
      this.run('DELETE FROM pair_codes WHERE expires_at <= ?', this.now());
      const codeHash = hash(readPairCode(code));
      const found = this.one<{ space_id: number }>(
        `SELECT d.space_id FROM pair_codes c JOIN devices d ON d.id = c.device_id
          WHERE c.code_hash = ?`,
        codeHash,
      );
      if (!found) return null;
      this.run('DELETE FROM pair_codes WHERE code_hash = ?', codeHash);
      return this.addDevice(found.space_id, deviceName);
    });
  }

  // The device a key belongs to, or null.
  deviceOf(key: string): Device | null {
    const found = this.one<{ id: string; space_id: number; last_seen_at: number }>(
      'SELECT id, space_id, last_seen_at FROM devices WHERE key_hash = ?',
      hash(key),
    );
    if (!found) return null;
    // Devices ask every few seconds; that needn't be a write to the disk each time.
    if (this.now() - found.last_seen_at >= SEEN_EVERY_MS) {
      this.run('UPDATE devices SET last_seen_at = ? WHERE id = ?', this.now(), found.id);
    }
    return { id: found.id, spaceId: found.space_id };
  }

  devices(asking: Device): SyncDevice[] {
    return this.all<{ id: string; name: string; added_at: number; last_seen_at: number }>(
      `SELECT id, name, added_at, last_seen_at FROM devices WHERE space_id = ?
        ORDER BY added_at, rowid`,
      asking.spaceId,
    ).map((row) => ({
      id: row.id,
      name: row.name,
      addedAt: iso(row.added_at),
      lastSeenAt: iso(row.last_seen_at),
      current: row.id === asking.id,
    }));
  }

  // Its key stops working at once. Without any device left nobody could reach the documents, so
  // they go too. False when the space has no such device.
  removeDevice(asking: Device, id: string): boolean {
    return this.transaction(() => {
      const { changes } = this.run(
        'DELETE FROM devices WHERE id = ? AND space_id = ?',
        ...[id, asking.spaceId],
      );
      this.run(
        'DELETE FROM spaces WHERE id = ? AND id NOT IN (SELECT space_id FROM devices)',
        asking.spaceId,
      );
      return changes > 0;
    });
  }

  // Whether the device has had its changes from this server as it is now. A device that has seen a
  // change this server never gave out shows that the file was put back from an older copy: what came
  // after that copy is missing here. A new id then makes every device start over, also those that
  // ask later, when the numbers have caught up.
  knows(device: Device, serverId: string, seen: number): boolean {
    if (serverId !== this.serverId()) return false;
    if (seen <= this.lastChange(device)) return true;
    this.run('UPDATE server SET id = ?', randomUUID());
    return false;
  }

  lastChange(device: Device): number {
    return this.one<{ last_change: number }>(
      'SELECT last_change FROM spaces WHERE id = ?',
      device.spaceId,
    )!.last_change;
  }

  // Keeps each document that's newer than what's here. All of them or none, so a device that gets
  // no answer can just send them again.
  push(device: Device, documents: SyncEnvelope[]): PushResult[] {
    return this.transaction(() => documents.map((document) => this.keep(device, document)));
  }

  private keep(
    { spaceId }: Device,
    { kind, key, format, changedAt, body }: SyncEnvelope,
  ): PushResult {
    const time = Date.parse(changedAt);
    const text = body === null ? null : JSON.stringify(body);
    const known = this.one<{ format: number; changed_at: number; body: string | null }>(
      'SELECT format, changed_at, body FROM documents WHERE space_id = ? AND kind = ? AND key = ?',
      ...[spaceId, kind, key],
    );
    if (known && known.format > format) return 'newer-format';
    if (known && known.changed_at >= time) {
      // The same change again: the answer to the first try got lost.
      return known.changed_at === time && known.body === text ? 'stored' : 'older';
    }
    const { last_change } = this.one<{ last_change: number }>(
      'UPDATE spaces SET last_change = last_change + 1 WHERE id = ? RETURNING last_change',
      spaceId,
    )!;
    this.run(
      `INSERT OR REPLACE INTO documents (space_id, kind, key, change, format, changed_at, body)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ...[spaceId, kind, key, last_change, format, time, text],
    );
    return 'stored';
  }

  // The documents of one kind that changed after a change number, oldest change first.
  changes(
    device: Device,
    kind: string,
    after: number,
  ): { documents: SyncEnvelope[]; readUpTo: number; more: boolean } {
    const documents: SyncEnvelope[] = [];
    let readUpTo = after;
    let characters = 0;
    const rows = this.db
      .prepare(
        `SELECT key, change, format, changed_at, body FROM documents
          WHERE space_id = ? AND kind = ? AND change > ? ORDER BY change`,
      )
      .iterate(device.spaceId, kind, after) as Iterable<{
      key: string;
      change: number;
      format: number;
      changed_at: number;
      body: string | null;
    }>;
    for (const row of rows) {
      if (documents.length >= PAGE_DOCUMENTS || characters >= PAGE_CHARACTERS) {
        return { documents, readUpTo, more: true };
      }
      documents.push({
        kind,
        key: row.key,
        format: row.format,
        changedAt: iso(row.changed_at),
        body: row.body === null ? null : JSON.parse(row.body),
      });
      readUpTo = row.change;
      characters += row.body?.length ?? 0;
    }
    return { documents, readUpTo, more: false };
  }

  private one<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined;
  }
  private all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }
  private run(sql: string, ...params: SQLInputValue[]) {
    return this.db.prepare(sql).run(...params);
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

const iso = (time: number) => new Date(time).toISOString();
