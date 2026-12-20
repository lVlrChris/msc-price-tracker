import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type {
  ChangesResponse,
  CreateSpaceRequest,
  PairCode,
  Paired,
  PairRequest,
  PushRequest,
  PushResponse,
  SyncDevice,
  SyncError,
} from '../../shared/sync.js';
import { Attempts } from './attempts.ts';
import { same } from './keys.ts';
import type { Device, NewDevice, Store } from './store.ts';

// The requests (docs/sync-plan.md; their shapes are in shared/sync.d.ts). `satisfies` below holds
// what's checked here to those shapes, so the app and the service can't drift apart.

const MAX_REQUEST_BYTES = 16 * 1024 * 1024;

const name = z.string().trim().min(1).max(100);
const code = z.string().min(1).max(200);
const count = z.number().int().nonnegative();

const createSpaceRequest = z.object({
  setupCode: code,
  deviceName: name,
}) satisfies z.ZodType<CreateSpaceRequest>;

const pairRequest = z.object({ code, deviceName: name }) satisfies z.ZodType<PairRequest>;

const kind = z.string().regex(/^[a-z][a-z-]{0,49}$/);
const pushRequest = z.object({
  serverId: z.string(),
  seen: count,
  documents: z
    .array(
      z.object({
        kind,
        key: z.string().min(1).max(200),
        format: z.number().int().positive(),
        changedAt: z.iso.datetime(),
        // An object, or null for a deleted document. What's in it is the devices' business.
        body: z.record(z.string(), z.unknown()).nullable(),
      }),
    )
    .min(1)
    .max(500),
}) satisfies z.ZodType<PushRequest>;

// In a web address everything is text.
const number = z
  .string()
  .regex(/^\d{1,15}$/)
  .transform(Number);
const changesQuery = z.object({ kind, after: number, serverId: z.string(), seen: number });

type Status = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500;

// Any answer that isn't a success, thrown from wherever it's found out.
class Refusal extends Error {
  readonly status: Status;
  readonly body: SyncError;
  constructor(status: Status, error: SyncError['error'], message: string, serverId?: string) {
    super(message);
    this.status = status;
    this.body = { error, message, ...(serverId && { serverId }) };
  }
}

export type Options = { store: Store; setupCode: string; now?: () => number };

export function createApp({ store, setupCode, now }: Options) {
  const app = new Hono<{ Variables: { device: Device } }>();
  const attempts = new Attempts(now);

  app.onError((error, c) => {
    if (error instanceof Refusal) return c.json(error.body, error.status);
    if (error instanceof HTTPException && error.status < 500) {
      return c.json<SyncError>({ error: 'bad-request', message: error.message }, 400);
    }
    console.error(error);
    return c.json<SyncError>({ error: 'server-error', message: 'Something went wrong here.' }, 500);
  });
  app.notFound((c) => c.json<SyncError>({ error: 'not-found', message: 'No such address.' }, 404));
  app.use(
    bodyLimit({
      maxSize: MAX_REQUEST_BYTES,
      onError: () => {
        throw new Refusal(413, 'too-large', 'Too much at once.');
      },
    }),
  );

  // Kubernetes asks this: the process answers, and its database does too.
  app.get('/healthz', (c) => {
    store.serverId();
    return c.text('ok');
  });

  const paired = ({ deviceId, key }: NewDevice): Paired => ({
    deviceId,
    key,
    serverId: store.serverId(),
  });
  // For the two requests without a key: a code that's tried, and what it gives when it's right.
  function tryCode(attempt: () => NewDevice | null): Paired {
    const wait = attempts.wait();
    if (wait > 0) {
      throw new Refusal(429, 'too-many-attempts', `Too many wrong codes. Wait ${wait} seconds.`);
    }
    const device = attempt();
    if (!device) {
      attempts.wasWrong();
      throw new Refusal(403, 'wrong-code', 'That code is wrong, used or too old.');
    }
    return paired(device);
  }

  app.post('/v1/spaces', async (c) => {
    const request = await read(c, createSpaceRequest);
    return c.json<Paired>(
      tryCode(() =>
        same(request.setupCode, setupCode) ? store.createSpace(request.deviceName) : null,
      ),
    );
  });

  app.post('/v1/pair', async (c) => {
    const request = await read(c, pairRequest);
    return c.json<Paired>(tryCode(() => store.pair(request.code, request.deviceName)));
  });

  // Everything below needs a device's key.
  app.use('/v1/*', async (c, next) => {
    const key = /^Bearer (\S+)$/.exec(c.req.header('Authorization') ?? '')?.[1];
    const device = key ? store.deviceOf(key) : null;
    if (!device) throw new Refusal(401, 'not-paired', "This device isn't paired.");
    c.set('device', device);
    await next();
  });

  app.post('/v1/pair-codes', (c) => {
    const { code, expiresAt } = store.createPairCode(c.var.device);
    return c.json<PairCode>({ code, expiresAt: new Date(expiresAt).toISOString() });
  });

  app.get('/v1/devices', (c) => c.json<SyncDevice[]>(store.devices(c.var.device)));
  app.delete('/v1/devices/:id', (c) => {
    if (!store.removeDevice(c.var.device, c.req.param('id'))) {
      throw new Refusal(404, 'not-found', 'No such device.');
    }
    return c.body(null, 204);
  });

  function checkServer(device: Device, serverId: string, seen: number): void {
    if (store.knows(device, serverId, seen)) return;
    throw new Refusal(409, 'other-server', 'This server is new. Start over.', store.serverId());
  }

  app.post('/v1/push', async (c) => {
    const { serverId, seen, documents } = await read(c, pushRequest);
    const { device } = c.var;
    checkServer(device, serverId, seen);
    const results = store.push(device, documents);
    return c.json<PushResponse>({ results, lastChange: store.lastChange(device) });
  });

  app.get('/v1/changes', (c) => {
    const { kind, after, serverId, seen } = check(changesQuery, c.req.query());
    checkServer(c.var.device, serverId, Math.max(seen, after));
    return c.json<ChangesResponse>(store.changes(c.var.device, kind, after));
  });

  return app;
}

async function read<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const json: unknown = await c.req.json().catch((error: unknown) => {
    if (error instanceof Refusal) throw error; // too large, found out while reading
    throw new Refusal(400, 'bad-request', "That isn't JSON.");
  });
  return check(schema, json);
}

function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const [{ path, message }] = result.error.issues;
  throw new Refusal(400, 'bad-request', `${path.join('.') || 'request'}: ${message}`);
}
