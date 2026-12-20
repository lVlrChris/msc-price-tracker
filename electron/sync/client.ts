import type {
  ChangesResponse,
  PairCode,
  Paired,
  PushRequest,
  PushResponse,
  Seen,
  SyncDevice,
  SyncError,
} from '../../shared/sync.js';

// The requests to the sync service (server/). Their shapes are in shared/sync.d.ts.

const TIMEOUT_MS = 30_000;

// The service answered, and said no.
export class Refused extends Error {
  constructor(
    readonly reason: SyncError['error'],
    message: string,
    readonly serverId?: string,
  ) {
    super(message);
  }
}

// No answer, or not one from a sync service: offline, the VPN is off, the server is restarting.
export class Unreachable extends Error {}

// What you type, as the address to use: "sync.example.com" is enough. Always HTTPS, because the
// device's key goes with every request; only this computer itself may go without.
export function serverAddress(typed: string): string {
  const text = typed.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new Error("That isn't a web address.");
  }
  const here = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && here)) {
    throw new Error('The address has to start with https://.');
  }
  return url.origin;
}

export type Options = { fetch?: typeof fetch; signal?: AbortSignal };

export class SyncClient {
  constructor(
    private readonly address: string,
    private readonly key: string | null,
    private readonly options: Options = {},
  ) {}

  createSpace(setupCode: string, deviceName: string): Promise<Paired> {
    return this.ask('POST', '/v1/spaces', { setupCode, deviceName });
  }
  pair(code: string, deviceName: string): Promise<Paired> {
    return this.ask('POST', '/v1/pair', { code, deviceName });
  }
  pairCode(): Promise<PairCode> {
    return this.ask('POST', '/v1/pair-codes');
  }
  devices(): Promise<SyncDevice[]> {
    return this.ask('GET', '/v1/devices');
  }
  async removeDevice(id: string): Promise<void> {
    await this.ask('DELETE', `/v1/devices/${encodeURIComponent(id)}`);
  }
  push(request: PushRequest): Promise<PushResponse> {
    return this.ask('POST', '/v1/push', request);
  }
  changes({ kind, after, serverId, seen }: Seen & { kind: string; after: number }) {
    const query = new URLSearchParams({
      ...{ kind, serverId },
      ...{ after: String(after), seen: String(seen) },
    });
    return this.ask<ChangesResponse>('GET', `/v1/changes?${query}`);
  }

  private async ask<T>(method: string, path: string, body?: unknown): Promise<T> {
    const { fetch: send = fetch, signal } = this.options;
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let status: number;
    let text: string;
    try {
      const response = await send(this.address + path, {
        method,
        headers: {
          ...(this.key && { Authorization: `Bearer ${this.key}` }),
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        // A redirect would take the key along to wherever it points.
        redirect: 'error',
      });
      status = response.status;
      text = await response.text();
    } catch (error) {
      signal?.throwIfAborted();
      throw new Unreachable("The server doesn't answer.", { cause: error });
    }
    if (status === 204) return undefined as T;

    let answer: unknown;
    try {
      answer = JSON.parse(text);
    } catch {
      // A proxy's own error page, most likely.
      throw new Unreachable("There's no sync service at this address.");
    }
    if (status >= 200 && status < 300) return answer as T;
    const { error, message, serverId } = answer as Partial<SyncError>;
    if (!error || status >= 500) throw new Unreachable('The server has a problem.');
    throw new Refused(error, message ?? error, serverId);
  }
}
