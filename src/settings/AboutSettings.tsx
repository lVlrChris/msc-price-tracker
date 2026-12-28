import type { AppVersion, UpdateStatus } from './use-app-version';

// Settings → About: the running version, and Check for updates. The app checks on its own when
// it starts and every half hour (electron/app/updater.ts); the button is for not waiting.
export function AboutSettings({ shellInfo, update, check }: AppVersion) {
  const installed = shellInfo?.packaged === true;

  return (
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
      <div className="setting">
        <dt>Credits</dt>
        <dd>
          <span>Sounds by Kenney (Interface Sounds, CC0)</span>
        </dd>
      </div>
    </dl>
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
