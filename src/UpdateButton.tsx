import { useEffect, useState } from 'react';
import { RefreshIcon } from './icons';

// Shown in the top bar once the installed app has downloaded a new version
// (electron/app/updater.ts). Without it, the update still installs the next time the app quits:
// this only lets you have it now. Under npm run dev it never shows.
export function UpdateButton() {
  const [version, setVersion] = useState<string | null>(null);
  const [restarting, setRestarting] = useState(false);

  useEffect(() => {
    let current = true;
    void window.shellApi.getUpdateReady().then((ready) => {
      if (current && ready !== null) setVersion(ready);
    });
    const stop = window.shellApi.onUpdateReady(setVersion);
    return () => {
      current = false;
      stop();
    };
  }, []);

  if (version === null) return null;

  const restart = () => {
    setRestarting(true);
    void window.shellApi.installUpdate();
  };

  const label = restarting ? 'Restarting…' : 'Restart to update';
  // In a narrow window the label is hidden (App.css), so it is also the button's name.
  return (
    <button
      className="update"
      onClick={restart}
      disabled={restarting}
      aria-label={label}
      title={`Version ${version} is downloaded. It installs when you close the app, or now with a restart.`}
    >
      <RefreshIcon size={16} />
      <span className="update-label">{label}</span>
    </button>
  );
}
