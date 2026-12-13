// Keeps the installed app up to date from GitHub Releases. Each release carries latest.yml
// (written by electron-builder next to the installer, attached by release.yml): the newest
// version and the installer's checksum. On start, and every few hours after, this reads it;
// a newer version downloads in the background and installs the next time the app quits.
// Restart now (the top bar) installs it at once. Only in the installed app: under npm run dev
// there is nothing to update.
import updater from 'electron-updater';
import type { UpdateCheck } from '../../shared/types.js';

// electron-updater is CommonJS and defines autoUpdater with a getter, which Node can't see
// as a named export from ESM: hence the default import.
const { autoUpdater } = updater;

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;

let readyVersion: string | null = null;
let restarting = false;

type UpdaterHooks = {
  // A new version is downloaded and installs when you quit (or on Restart now).
  onReady: (version: string) => void;
  // Restart now got as far as closing the database, then the installer couldn't start.
  onRestartFailed: () => void;
};

export function startUpdater(hooks: UpdaterHooks) {
  // The defaults, spelled out: download without asking, install on quit.
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-downloaded', (info) => {
    readyVersion = info.version;
    hooks.onReady(info.version);
  });
  // Offline, GitHub down, a release still being built: try again at the next check.
  autoUpdater.on('error', (error) => {
    console.error('Update:', error.message);
    if (restarting) hooks.onRestartFailed();
  });

  const check = () => void autoUpdater.checkForUpdates().catch(() => {}); // logged by 'error'
  check();
  setInterval(check, CHECK_EVERY_MS);
}

// The downloaded version waiting to install, if any.
export function updateReady(): string | null {
  return readyVersion;
}

// Check for updates in Settings: the same check as the timed one, now. A check already under way
// (the timed one, or an earlier click) is shared, not started twice: electron-updater does that.
export async function checkForUpdateNow(): Promise<UpdateCheck> {
  if (readyVersion !== null) return { kind: 'ready', version: readyVersion };
  try {
    const result = await autoUpdater.checkForUpdates();
    // null: the updater is off, which it is outside the installed app.
    if (result === null) return { kind: 'failed' };
    if (!result.isUpdateAvailable) return { kind: 'up-to-date' };
    // A small update can finish downloading while the check returns.
    if (readyVersion !== null) return { kind: 'ready', version: readyVersion };
    return { kind: 'downloading', version: result.updateInfo.version };
  } catch {
    return { kind: 'failed' }; // logged by 'error'
  }
}

// Runs the downloaded installer silently and starts the new version after it. The caller
// closes the database first: the installer force-closes the app about a second after it
// starts, and quitting normally could take longer than that.
export function installUpdateNow() {
  restarting = true;
  autoUpdater.quitAndInstall(true, true);
}
