import { useEffect, useState } from 'react';
import type { ShellInfo, UpdateCheck } from '../../shared/types';

// Before the first click, and while a click's check is under way; after it, what it found.
type UpdateStatus = { kind: 'idle' } | { kind: 'checking' } | UpdateCheck;

// Settings → About: the running version, and Check for updates. The app checks on its own when
// it starts and every half hour (electron/app/updater.ts); the button is for not waiting.
export function AboutSettings() {
  const [shellInfo, setShellInfo] = useState<ShellInfo | null>(null);
  const [update, setUpdate] = useState<UpdateStatus>({ kind: 'idle' });

  useEffect(() => {
    window.shellApi
      .getShellInfo()
      .then(setShellInfo)
      .catch(() => {}); // the row keeps its placeholder
  }, []);

  // A version the timed check already downloaded, and one that finishes downloading while
  // Settings is open (after a click, or on its own).
  useEffect(() => {
    let current = true;
    void window.shellApi.getUpdateReady().then((version) => {
      if (current && version !== null) setUpdate({ kind: 'ready', version });
    });
    const stop = window.shellApi.onUpdateReady((version) => setUpdate({ kind: 'ready', version }));
    return () => {
      current = false;
      stop();
    };
  }, []);

  const check = () => {
    setUpdate({ kind: 'checking' });
    window.shellApi
      .checkForUpdate()
      .then(setUpdate)
      .catch(() => setUpdate({ kind: 'failed' }));
  };

  const installed = shellInfo?.packaged === true;

  return (
    <>
      <h3>About</h3>
      <dl className="settings-list">
        <div className="setting">
          <dt>Version</dt>
          <dd>
            <span className="setting-value num">{shellInfo?.version ?? '…'}</span>
            <span className="setting-help" aria-live="polite">
              {shellInfo === null
                ? 'Reading the version…'
                : !installed
                  ? 'Running from source (npm run dev). Only the installed app updates itself.'
                  : updateHelp(update)}
            </span>
          </dd>
          {/* One label in every state, so the button keeps its width: the line above says
              what the check is doing. */}
          <button
            onClick={check}
            disabled={!installed || update.kind === 'checking' || update.kind === 'ready'}
          >
            Check for updates
          </button>
        </div>
      </dl>
    </>
  );
}

function updateHelp(update: UpdateStatus): string {
  switch (update.kind) {
    case 'idle':
      return 'The app looks for new versions every half hour. They download on their own and install when you quit.';
    case 'checking':
      return 'Checking for a newer version…';
    case 'up-to-date':
      return 'This is the newest version.';
    case 'downloading':
      return `Version ${update.version} is downloading. Restart to update appears in the top bar when it's done.`;
    case 'ready':
      return `Version ${update.version} is downloaded. It installs when you quit, or now with Restart to update in the top bar.`;
    case 'failed':
      return "Couldn't check for updates. The app tries again on its own within half an hour.";
  }
}
