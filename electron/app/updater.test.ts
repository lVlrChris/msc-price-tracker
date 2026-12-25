import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

// Stands in for electron-updater, which only works inside the installed app: the test decides
// what each check finds, and fires the events a download would.
const fake = vi.hoisted(() => ({
  autoUpdater: null as unknown as EventEmitter & {
    checkForUpdates: ReturnType<typeof vi.fn>;
    quitAndInstall: ReturnType<typeof vi.fn>;
    autoDownload?: boolean;
    autoInstallOnAppQuit?: boolean;
  },
}));
vi.mock('electron-updater', () => ({ default: fake }));

const upToDate = { isUpdateAvailable: false, updateInfo: { version: '1.0.0' } };
const hooks = { onReady: vi.fn(), onRestartFailed: vi.fn() };

// The updater remembers the downloaded version in the module, so each test loads a fresh one.
async function loadUpdater() {
  vi.resetModules();
  return import('./updater');
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fake.autoUpdater = Object.assign(new EventEmitter(), {
    checkForUpdates: vi.fn().mockResolvedValue(upToDate),
    quitAndInstall: vi.fn(),
  });
  hooks.onReady.mockReset();
  hooks.onRestartFailed.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('checks on start, then every half hour while the app stays open', async () => {
  const { startUpdater, CHECK_EVERY_MS } = await loadUpdater();
  expect(CHECK_EVERY_MS).toBe(30 * 60 * 1000);

  startUpdater(hooks);
  expect(fake.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS - 1);
  expect(fake.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fake.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(4 * CHECK_EVERY_MS);
  expect(fake.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(6);
});

test('a downloaded update is announced, and never restarts the app by itself', async () => {
  const { startUpdater, updateReady, CHECK_EVERY_MS } = await loadUpdater();
  startUpdater(hooks);
  expect(fake.autoUpdater.autoDownload).toBe(true);
  expect(updateReady()).toBeNull();

  fake.autoUpdater.emit('update-downloaded', { version: '1.1.0' });
  expect(hooks.onReady).toHaveBeenCalledWith('1.1.0');
  expect(updateReady()).toBe('1.1.0');

  await vi.advanceTimersByTimeAsync(10 * CHECK_EVERY_MS);
  expect(fake.autoUpdater.quitAndInstall).not.toHaveBeenCalled();
});

test('a failed check stays quiet, and the next one still runs', async () => {
  const { startUpdater, CHECK_EVERY_MS } = await loadUpdater();
  fake.autoUpdater.checkForUpdates.mockImplementationOnce(async () => {
    const offline = new Error('net::ERR_INTERNET_DISCONNECTED');
    fake.autoUpdater.emit('error', offline);
    throw offline;
  });

  startUpdater(hooks);
  await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);

  expect(fake.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2);
  expect(hooks.onReady).not.toHaveBeenCalled();
  expect(hooks.onRestartFailed).not.toHaveBeenCalled();
});

// Vitest fails the run on an unhandled rejection, which is what this would be otherwise.
test('a download that fails halfway stays quiet, on a timed check and on a click', async () => {
  const { startUpdater, checkForUpdateNow } = await loadUpdater();
  fake.autoUpdater.checkForUpdates.mockImplementation(async () => ({
    isUpdateAvailable: true,
    updateInfo: { version: '1.1.0' },
    downloadPromise: Promise.reject(new Error('net::ERR_CONNECTION_RESET')),
  }));

  startUpdater(hooks);
  await vi.advanceTimersByTimeAsync(0);
  expect(await checkForUpdateNow()).toEqual({ kind: 'downloading', version: '1.1.0' });
  expect(hooks.onReady).not.toHaveBeenCalled();
});

test('Check for updates says what it found', async () => {
  const { startUpdater, checkForUpdateNow } = await loadUpdater();
  startUpdater(hooks);
  expect(await checkForUpdateNow()).toEqual({ kind: 'up-to-date' });

  fake.autoUpdater.checkForUpdates.mockRejectedValueOnce(new Error('offline'));
  expect(await checkForUpdateNow()).toEqual({ kind: 'failed' });

  fake.autoUpdater.emit('update-downloaded', { version: '1.1.0' });
  expect(await checkForUpdateNow()).toEqual({ kind: 'ready', version: '1.1.0' });
});
