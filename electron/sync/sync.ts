import { setTimeout as sleep } from 'node:timers/promises';
import type { PairCode, Paired, SyncDevice, SyncKind } from '../../shared/sync.js';
import type { SyncPause, SyncSetupResult, SyncStatus } from '../../shared/types.js';
import type { Sql } from '../db/db.js';
import type { References } from './bodies.js';
import { checkDocument } from './checks.js';
import { Refused, serverAddress, SyncClient, Unreachable, type Options } from './client.js';
import { applyDocument, readDocument } from './documents.js';
import type { Link, LinkStore } from './link.js';
import {
  countPending,
  markSent,
  pendingDocuments,
  queueUntracked,
  readUpTo,
  saveReadUpTo,
  startOver,
  startTracking,
  stopTracking,
  SYNC_KINDS,
} from './tracking.js';

// Keeps this device and the sync service the same, while the app runs (docs/sync-plan.md). It looks
// for changes made here every 2 seconds, which costs one small query, and asks the server for news
// every 10. A round always reads first: then a device that joins knows what the others have before
// it decides what only it has.

const LOOK_EVERY_MS = 2_000;
const ASK_EVERY_MS = 10_000;
// After a failure: 10 seconds, 20, 40, and then every minute.
const LONGEST_WAIT_MS = 60_000;
// A paused kind is tried again now and then: the reason may be gone.
const TRY_PAUSED_AFTER_MS = 10 * 60_000;
const LEARN_AGAIN_AFTER_MS = 60 * 60_000;
// Read in one transaction, which holds the app's only database connection: a moment's work.
const SEND_AT_ONCE = 50;
// The service takes 16 MB at once. A batch ends with the document that passes this: long training
// sessions are big.
const SEND_CHARACTERS = 4_000_000;
const REPORT_EVERY = 50;
// The last changes get this long when the app closes. Nothing is lost without it: they're sent the
// next time it runs.
const LAST_ROUND_MS = 3_000;

export type Database = Sql & { transaction<T>(work: (tx: Sql) => Promise<T>): Promise<T> };

export type SyncOptions = {
  db: Database;
  link: LinkStore;
  // Downloads the item, map or recipe list again, because a document has some this device doesn't
  // know.
  learn: (missing: References) => Promise<void>;
  onStatus?: (status: SyncStatus) => void;
  onData?: (kinds: SyncKind[]) => void;
  // For the tests: a service without a network in between, and no waiting.
  fetch?: typeof fetch;
  lookEveryMs?: number;
  askEveryMs?: number;
};

type On = Extract<SyncStatus, { on: true }>;

export class Sync {
  private status: SyncStatus;
  private ready = false; // the app's lists are in, so documents can be saved
  private finished = false; // the app is closing
  private running: { stop: AbortController; done: Promise<void> } | null = null;
  private round: Promise<void> | null = null;
  private seen = 0; // the highest change number had from this server
  private queued = new Set<SyncKind>(); // kinds whose own documents were looked through, this run
  private paused = new Map<SyncKind, SyncPause & { until: number }>();
  private learnedAt = -Infinity;
  private readonly lookEvery: number;
  private readonly askEvery: number;

  static async open(options: SyncOptions): Promise<Sync> {
    return new Sync(options, await options.link.load());
  }

  private constructor(
    private readonly options: SyncOptions,
    private link: Link | null,
  ) {
    this.lookEvery = options.lookEveryMs ?? LOOK_EVERY_MS;
    this.askEvery = options.askEveryMs ?? ASK_EVERY_MS;
    this.status = this.link ? this.statusOf(this.link) : { on: false };
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  // Once, when the item and map lists are in: documents point at them.
  start(): void {
    if (this.finished) return;
    this.ready = true;
    this.run();
  }

  // When the app closes: one last round if something waits, and then it's safe to close the database.
  async finish(): Promise<void> {
    this.ready = false;
    this.finished = true;
    if (this.link && this.status.on && this.status.state === 'up-to-date') {
      const enough = AbortSignal.timeout(LAST_ROUND_MS);
      await this.sendLast(enough).catch(() => {});
    }
    // Not longer than this either: it may be in the middle of downloading the item list.
    await Promise.race([this.halt(), sleep(LAST_ROUND_MS, undefined, { ref: false })]);
    await this.rememberWhen();
  }

  // ---- Pairing ----

  setUp(address: string, setupCode: string, deviceName: string): Promise<SyncSetupResult> {
    return this.pairWith(address, deviceName, (client) =>
      client.createSpace(setupCode.trim(), deviceName),
    );
  }

  join(address: string, code: string, deviceName: string): Promise<SyncSetupResult> {
    return this.pairWith(address, deviceName, (client) => client.pair(code, deviceName));
  }

  private async pairWith(
    typed: string,
    deviceName: string,
    ask: (client: SyncClient) => Promise<Paired>,
  ): Promise<SyncSetupResult> {
    if (this.status.on && this.status.state !== 'not-paired') {
      return { ok: false, message: 'This device syncs already.' };
    }
    let address: string;
    let paired: Paired;
    try {
      address = serverAddress(typed);
      paired = await ask(this.client(address, null));
    } catch (error) {
      return { ok: false, message: (error as Error).message };
    }
    await this.halt();
    await this.options.db.transaction(async (tx) => {
      for (const kind of SYNC_KINDS) await startTracking(tx, kind);
      await startOver(tx);
    });
    const { deviceId, key, serverId } = paired;
    this.link = { address, deviceId, deviceName, key, serverId, syncedAt: null };
    await this.options.link.save(this.link);
    this.forget();
    this.report(this.statusOf(this.link));
    this.run();
    return { ok: true };
  }

  // This device keeps everything it has. The server forgets it, if it can be reached now; otherwise
  // it stays in the other devices' list until it's removed there.
  async turnOff(): Promise<void> {
    const { link } = this;
    if (!link) return;
    await this.halt();
    await this.client(link.address, link.key, AbortSignal.timeout(5_000))
      .removeDevice(link.deviceId)
      .catch(() => {});
    this.link = null;
    this.options.link.clear();
    await this.options.db.transaction(stopTracking);
    this.forget();
    this.report({ on: false });
  }

  devices(): Promise<SyncDevice[]> {
    return this.ours().devices();
  }
  removeDevice(id: string): Promise<void> {
    return this.ours().removeDevice(id);
  }
  pairCode(): Promise<PairCode> {
    return this.ours().pairCode();
  }

  private ours(): SyncClient {
    if (!this.link) throw new Error('Sync is off.');
    return this.client(this.link.address, this.link.key);
  }

  private client(address: string, key: string | null, signal?: AbortSignal): SyncClient {
    const options: Options = { signal, ...(this.options.fetch && { fetch: this.options.fetch }) };
    return new SyncClient(address, key, options);
  }

  // What's only true for one connection.
  private forget(): void {
    this.seen = 0;
    this.queued.clear();
    this.paused.clear();
  }

  // ---- The loop ----

  private run(): void {
    if (!this.ready || !this.link || this.running) return;
    const stop = new AbortController();
    this.running = { stop, done: this.loop(stop.signal) };
  }

  private async halt(): Promise<void> {
    const { running } = this;
    if (!running) return;
    running.stop.abort();
    await running.done;
    this.running = null;
  }

  // Ends when it's halted, or when the server no longer knows this device.
  private async loop(signal: AbortSignal): Promise<void> {
    let failures = 0;
    let askedAt = -Infinity;
    while (!signal.aborted) {
      const due = Date.now() - askedAt >= this.askEvery;
      if (failures > 0 || due || (await this.waitingHere())) {
        askedAt = Date.now();
        const state = await this.oneRound(signal);
        if (state === null || state === 'not-paired') return;
        failures = state === 'up-to-date' ? 0 : failures + 1;
      }
      const wait =
        failures === 0
          ? this.lookEvery
          : Math.min(this.askEvery * 2 ** (failures - 1), LONGEST_WAIT_MS);
      await sleep(wait, undefined, { signal }).catch(() => {});
    }
  }

  private async waitingHere(): Promise<boolean> {
    // A database that fails here fails in the round too, which says so.
    return countPending(this.options.db, this.kinds()).then(
      (count) => count > 0,
      () => true,
    );
  }

  // One round, and what came of it. Null: it was stopped halfway.
  private async oneRound(signal: AbortSignal): Promise<On['state'] | null> {
    try {
      this.round = this.exchange(signal);
      await this.round;
      this.update({
        ...{ state: 'up-to-date', error: null, waiting: 0, received: 0 },
        syncedAt: new Date(Date.now()),
      });
      return 'up-to-date';
    } catch (error) {
      if (signal.aborted) return null;
      const before = this.status;
      const waiting = await countPending(this.options.db, this.kinds()).catch(() => 0);
      const state =
        error instanceof Unreachable
          ? 'offline'
          : error instanceof Refused && error.reason === 'not-paired'
            ? 'not-paired'
            : 'failing';
      if (state === 'failing') console.error('Sync failed:', error);
      this.update({ state, error: (error as Error).message, waiting, received: 0 });
      if (before.on && before.state !== state) await this.rememberWhen();
      return state;
    } finally {
      this.round = null;
    }
  }

  private async exchange(signal: AbortSignal, startedOver = false): Promise<void> {
    const { db } = this.options;
    const client = this.client(this.link!.address, this.link!.key, signal);
    for (const [kind, { until }] of this.paused) {
      if (Date.now() >= until) this.paused.delete(kind);
    }
    try {
      for (const kind of SYNC_KINDS) {
        if (this.paused.has(kind)) continue;
        // Here too, not only when pairing: the database can be put back from a copy from before it.
        if (!this.queued.has(kind)) await startTracking(db, kind);
        await this.receive(client, kind, signal);
        // Once all the others' documents are in, what's left untracked is only here. Not for a
        // paused kind: it may have those documents, only not saved yet.
        if (!this.paused.has(kind) && !this.queued.has(kind)) {
          await queueUntracked(db, kind);
          this.queued.add(kind);
        }
      }
      await this.send(client, signal);
    } catch (error) {
      const other = error instanceof Refused ? error.serverId : undefined;
      if (!other || startedOver) throw error;
      // A new server, or one put back from an older copy: it gets everything again. First the
      // database and then the file: if it stops in between, the same answer brings it back here.
      await db.transaction(startOver);
      this.link = { ...this.link!, serverId: other };
      await this.options.link.save(this.link);
      this.seen = 0;
      await this.exchange(signal, true);
    }
  }

  private async receive(client: SyncClient, kind: SyncKind, signal: AbortSignal): Promise<void> {
    const { db, onData } = this.options;
    let after = await readUpTo(db, kind);
    for (let more = true; more;) {
      this.seen = Math.max(this.seen, after);
      const { serverId } = this.link!;
      const page = await client.changes({ kind, after, serverId, seen: this.seen });
      let applied = 0;
      try {
        for (const envelope of page.documents) {
          signal.throwIfAborted();
          const checked = checkDocument(kind, envelope);
          if (!checked.ok) return this.pause(kind, checked.why, checked.details);
          // Each in a transaction of its own, so the app's own questions get their turn. If it stops
          // halfway the page comes again, and what's saved already counts as known.
          const save = () => db.transaction((tx) => applyDocument(tx, checked.document));
          let result = await save();
          if (result.kind === 'missing' && (await this.learn(result.references))) {
            result = await save();
          }
          if (result.kind === 'missing') {
            return this.pause(kind, 'unknown-items', JSON.stringify(result.references));
          }
          if (result.kind === 'applied' && ++applied % REPORT_EVERY === 0) {
            this.report({
              ...this.on(),
              state: 'syncing',
              received: this.on().received + REPORT_EVERY,
            });
          }
        }
      } finally {
        if (applied > 0) {
          this.update({ received: this.on().received + (applied % REPORT_EVERY) });
          onData?.([kind]);
        }
      }
      after = page.readUpTo;
      await saveReadUpTo(db, kind, after);
      more = page.more;
    }
    this.seen = Math.max(this.seen, after);
  }

  private async send(client: SyncClient, signal: AbortSignal): Promise<void> {
    const { db } = this.options;
    let waiting = await countPending(db, this.kinds());
    while (waiting > 0) {
      signal.throwIfAborted();
      this.update({ state: 'syncing', waiting });
      const documents = await db.transaction(async (tx) => {
        const changes = await pendingDocuments(tx, SEND_AT_ONCE, this.kinds());
        const read = [];
        let characters = 0;
        for (const change of changes) {
          const document = await readDocument(tx, change);
          read.push(document);
          characters += JSON.stringify(document).length;
          if (characters >= SEND_CHARACTERS) break;
        }
        return read;
      });
      if (documents.length === 0) return;
      const { serverId } = this.link!;
      const answer = await client.push({ serverId, seen: this.seen, documents });
      this.seen = Math.max(this.seen, answer.lastChange);
      await db.transaction(async (tx) => {
        for (const [i, document] of documents.entries()) {
          // 'older': the server has a later change, which comes with the next read.
          if (answer.results[i] !== 'newer-format') await markSent(tx, document);
          else this.pause(document.kind, 'newer-format', `${document.kind} ${document.key}`);
        }
      });
      waiting = await countPending(db, this.kinds());
    }
  }

  // The last changes, when the app closes. The loop may be in a round: that one finishes first.
  private async sendLast(enough: AbortSignal): Promise<void> {
    const limit = new Promise<never>((_, reject) => {
      enough.addEventListener('abort', () => reject(enough.reason), { once: true });
    });
    const last = async () => {
      await this.round?.catch(() => {});
      if (await this.waitingHere()) {
        await this.send(this.client(this.link!.address, this.link!.key, enough), enough);
      }
    };
    await Promise.race([last(), limit]);
  }

  // ---- Bookkeeping ----

  // The kinds that sync now: all but the paused ones.
  private kinds(): SyncKind[] {
    return SYNC_KINDS.filter((kind) => !this.paused.has(kind));
  }

  private pause(kind: SyncKind, why: SyncPause['why'], details: string): void {
    console.error(`Sync paused for ${kind}: ${why} (${details})`);
    this.paused.set(kind, { kind, why, until: Date.now() + TRY_PAUSED_AFTER_MS });
  }

  private async learn(missing: References): Promise<boolean> {
    if (Date.now() - this.learnedAt < LEARN_AGAIN_AFTER_MS) return false;
    this.learnedAt = Date.now();
    return this.options.learn(missing).then(
      () => true,
      (error: unknown) => {
        console.error('Downloading the lists again failed:', error);
        return false;
      },
    );
  }

  private statusOf({ address, syncedAt }: Link): On {
    return {
      ...{ on: true, address, state: 'starting', error: null, waiting: 0, received: 0 },
      syncedAt: syncedAt === null ? null : new Date(syncedAt),
      paused: [],
    };
  }

  private on(): On {
    if (this.status.on) return this.status;
    return this.statusOf(this.link!);
  }

  private update(changes: Partial<On>): void {
    const paused = [...this.paused.values()].map(({ kind, why }) => ({ kind, why }));
    this.report({ ...this.on(), ...changes, paused });
  }

  private report(status: SyncStatus): void {
    this.status = status;
    this.options.onStatus?.(status);
  }

  private async rememberWhen(): Promise<void> {
    if (!this.link || !this.status.on || !this.status.syncedAt) return;
    this.link = { ...this.link, syncedAt: this.status.syncedAt.toISOString() };
    await this.options.link.save(this.link);
  }
}
