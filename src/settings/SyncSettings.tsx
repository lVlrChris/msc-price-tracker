import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { PairCode, SyncDevice } from '../../shared/sync';
import type { SyncSetupResult, SyncStatus } from '../../shared/types';
import { formatAgo } from '../ui/format';
import { pauseText, syncText } from './sync-text';

type On = Extract<SyncStatus, { on: true }>;
type Way = 'set-up' | 'join';

// How often the list of devices is asked for while a pairing code is on screen.
const WATCH_FOR_DEVICE_MS = 3_000;

const errorText = (error: unknown) =>
  // Electron puts "Error invoking remote method '…': Error: " before the message.
  (error instanceof Error ? error.message : String(error)).replace(
    /^Error invoking .*?: \w+: /,
    '',
  );

// Settings → Sync: off, with the two ways to turn it on, or how it's going with your devices
// (electron/sync/sync.ts does the work).
export function SyncSettings() {
  const [status, setStatus] = useState<SyncStatus | null>(null);

  useEffect(() => {
    let current = true;
    let heard = false; // a change that arrives before the first answer is newer than it
    const stop = window.shellApi.onSyncStatus((next) => {
      heard = true;
      setStatus(next);
    });
    window.shellApi
      .getSyncStatus()
      .then((first) => {
        if (current && !heard) setStatus(first);
      })
      .catch(() => {}); // the row keeps its placeholder
    return () => {
      current = false;
      stop();
    };
  }, []);

  return (
    <>
      <h3>Sync</h3>
      <dl className="settings-list">
        {status === null ? (
          <div className="setting">
            <dt>Status</dt>
            <dd>
              <span className="setting-value">…</span>
            </dd>
          </div>
        ) : !status.on ? (
          <Pairing
            value="Off"
            help="Keeps your shop list, inventory and prices the same on all your devices, through a sync server of your own."
          />
        ) : (
          <>
            {status.state === 'not-paired' ? (
              <Pairing {...syncText(status)} address={status.address} turnOff />
            ) : (
              <StatusRow status={status} />
            )}
            {status.paused.map((pause) => {
              const { name, why } = pauseText(pause);
              return (
                <div className="setting" key={pause.kind}>
                  <dt>On hold</dt>
                  <dd>
                    <span className="setting-value">{name}</span>
                    <span className="setting-help">{why}</span>
                  </dd>
                </div>
              );
            })}
            {status.state !== 'not-paired' ? <Devices status={status} /> : null}
          </>
        )}
      </dl>
    </>
  );
}

// Not connected: set up the first device, or join with a code from one that's paired.
function Pairing({
  value,
  help,
  address = '',
  turnOff = false,
}: {
  value: string;
  help: string;
  address?: string;
  turnOff?: boolean;
}) {
  const [way, setWay] = useState<Way | null>(null);
  return (
    <div className="setting">
      <dt>Status</dt>
      <dd>
        <span className="setting-value">{value}</span>
        <span className="setting-help">{help}</span>
        {way ? (
          <PairForm key={way} way={way} address={address} onCancel={() => setWay(null)} />
        ) : null}
      </dd>
      <div className="setting-actions">
        <button aria-expanded={way === 'set-up'} onClick={() => setWay('set-up')}>
          Set up first device
        </button>
        <button aria-expanded={way === 'join'} onClick={() => setWay('join')}>
          Join with a code
        </button>
        {turnOff ? <TurnOff /> : null}
      </div>
    </div>
  );
}

function PairForm({ way, address, onCancel }: { way: Way; address: string; onCancel: () => void }) {
  const [server, setServer] = useState(address);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.shellApi
      .getDeviceName()
      .then((suggested) => setName((typed) => typed || suggested))
      .catch(() => {}); // type one
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const ask = way === 'join' ? window.shellApi.joinSync : window.shellApi.setUpSync;
    const result: SyncSetupResult = await ask(server, code, name).catch((err) => ({
      ok: false,
      message: errorText(err),
    }));
    // When it worked, the new status replaces this form.
    if (!result.ok) setError(result.message);
    setBusy(false);
  };

  return (
    <form className="sync-form" onSubmit={submit}>
      <label>
        <span>Server address</span>
        <input
          value={server}
          onChange={(e) => setServer(e.target.value)}
          placeholder="sync.example.com"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          required
        />
      </label>
      <label>
        <span>{way === 'join' ? 'Pairing code' : 'Setup code'}</span>
        <input
          className={way === 'join' ? 'num' : undefined}
          type={way === 'join' ? 'text' : 'password'}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={way === 'join' ? 'ABCD-2345' : undefined}
          autoComplete="off"
          spellCheck={false}
          required
        />
        <small>
          {way === 'join'
            ? 'From a device that syncs already: Settings, Sync, Pair another device.'
            : 'The code the server was installed with.'}
        </small>
      </label>
      <label>
        <span>Name of this device</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
      </label>
      {way === 'join' ? (
        <p className="setting-help">
          Where both devices have the same thing, the shared one replaces the one here. What only
          this device has is added.
        </p>
      ) : null}
      {error ? (
        <p className="setting-help invalid" role="alert">
          {error}
        </p>
      ) : null}
      <div className="sync-form-actions">
        <button type="submit" disabled={busy}>
          {way === 'join' ? 'Join' : 'Set up'}
        </button>
        <button type="button" className="link" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function StatusRow({ status }: { status: On }) {
  const { value, help } = syncText(status);
  return (
    <div className="setting">
      <dt>Status</dt>
      <dd>
        <span className="setting-value" aria-live="polite">
          {value}
        </span>
        <span className="setting-help num">{help}</span>
      </dd>
      <TurnOff />
    </div>
  );
}

function TurnOff() {
  return (
    <Confirm
      label="Turn off"
      question="This device keeps its data and stops sharing it."
      onConfirm={() => window.shellApi.turnOffSync()}
    />
  );
}

// A button that asks once more in its own place: pairing again takes a code, so a slip is annoying.
function Confirm({
  label,
  question,
  onConfirm,
  quiet = false,
}: {
  label: string;
  question: string;
  quiet?: boolean; // a link, for one that's repeated in a list
  onConfirm: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!asking) {
    return (
      <button className={quiet ? 'link' : undefined} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="setting-confirm">
      <span className="setting-help">{error ?? question}</span>
      <div className="sync-form-actions">
        <button
          autoFocus
          disabled={busy}
          onClick={() => {
            setBusy(true);
            onConfirm()
              .then(() => setAsking(false))
              .catch((err) => setError(errorText(err)))
              .finally(() => setBusy(false));
          }}
        >
          {label}
        </button>
        <button className="link" onClick={() => setAsking(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Devices({ status }: { status: On }) {
  const [devices, setDevices] = useState<SyncDevice[] | null>(null);
  const [code, setCode] = useState<PairCode | null>(null);
  const [joined, setJoined] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const known = useRef<Set<string> | null>(null); // the devices when the code was made

  const show = useCallback((list: SyncDevice[]) => {
    setDevices(list);
    const added = known.current && list.find(({ id }) => !known.current!.has(id));
    if (added) {
      known.current = null;
      setCode(null);
      setJoined(added.name);
    }
  }, []);

  // Again when the server is back: it couldn't answer before.
  const reachable = status.state === 'up-to-date' || status.state === 'syncing';
  useEffect(() => {
    if (reachable) window.shellApi.listSyncDevices().then(show, () => {}); // keeps what it shows
  }, [reachable, show]);

  // While a code is shown: is the other device in yet, and is the code still good?
  useEffect(() => {
    if (!code) return;
    const timer = setInterval(() => {
      if (Date.now() >= Date.parse(code.expiresAt)) setCode(null);
      else window.shellApi.listSyncDevices().then(show, () => {});
    }, WATCH_FOR_DEVICE_MS);
    return () => clearInterval(timer);
  }, [code, show]);

  const pairAnother = async () => {
    setJoined(null);
    setError(null);
    try {
      const list = await window.shellApi.listSyncDevices();
      setDevices(list);
      known.current = new Set(list.map(({ id }) => id));
      setCode(await window.shellApi.createPairCode());
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div className="setting">
      <dt>Devices</dt>
      <dd>
        {devices === null ? (
          <span className="setting-help">
            {reachable ? 'Loading…' : 'Shown when the server can be reached.'}
          </span>
        ) : (
          <ul className="sync-devices">
            {devices.map((device) => (
              <li key={device.id}>
                <span>
                  <span className="setting-value">{device.name}</span>
                  <span className="setting-help">
                    {device.current
                      ? 'This device'
                      : `Last seen ${formatAgo(new Date(device.lastSeenAt))}`}
                  </span>
                </span>
                {device.current ? null : (
                  <Confirm
                    label="Remove"
                    quiet
                    question={`${device.name} stops syncing and keeps its data.`}
                    onConfirm={async () => {
                      await window.shellApi.removeSyncDevice(device.id);
                      setDevices(await window.shellApi.listSyncDevices());
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {code ? (
          <div className="sync-code" role="status">
            <span className="setting-help">
              On the other device: Settings, Sync, Join with a code. The address is{' '}
              <b>{status.address.replace(/^https:\/\//, '')}</b> and the code is
            </span>
            <span className="sync-code-value num">{code.code}</span>
            <span className="setting-help">
              Works once, until{' '}
              {new Date(code.expiresAt).toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
              })}
              .
            </span>
          </div>
        ) : null}
        {joined ? (
          <span className="setting-help sync-joined" role="status">
            <b>{joined}</b> is paired. It gets your data now.
          </span>
        ) : null}
        {error ? (
          <span className="setting-help invalid" role="alert">
            {error}
          </span>
        ) : null}
      </dd>
      <button onClick={pairAnother} disabled={!reachable}>
        Pair another device
      </button>
    </div>
  );
}
