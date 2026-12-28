import { useEffect, useState } from 'react';
import type { CaptureSource } from '../../shared/types';
import {
  loadCollectFrames,
  loadMeasureSpeed,
  loadTemplate,
  loadWindowName,
} from '../game/scan-settings';
import type { SetupStep } from '../game/ScanSetup';
import { loadWatchSound, loadWatchVolume, WATCH_SOUNDS } from '../watchlist/watch-sound';
import { AboutSettings } from './AboutSettings';
import { AlertSettings } from './AlertSettings';
import { AppearanceSettings } from './AppearanceSettings';
import { DeveloperSettings } from './DeveloperSettings';
import { GameSettings } from './GameSettings';
import {
  aboutLine,
  alertsLine,
  developerLine,
  gameLine,
  SETTINGS_PAGES,
  syncLine,
  type SettingsPage,
} from './settings-menu';
import { SyncSettings } from './SyncSettings';
import { loadTheme, THEMES } from './theme';
import { useAppVersion } from './use-app-version';
import { useSyncStatus } from './use-sync-status';

type Props = {
  onSetup: (step: SetupStep) => void;
};

// Settings: a menu of topics and the open one's page beside it. The menu says how each topic is
// doing, so the state it shows lives here and the pages get it as props; each page saves its own.
// It always opens on Game, which is also where Change and Recalibrate come back to.
export function SettingsView({ onSetup }: Props) {
  const [page, setPage] = useState<SettingsPage>('game');
  const [windows, setWindows] = useState<CaptureSource[] | null>(null);
  const [soundId, setSoundId] = useState(() => loadWatchSound()?.id ?? 'off');
  const [volume, setVolume] = useState(loadWatchVolume);
  const [theme, setTheme] = useState(loadTheme);
  const [collectFrames, setCollectFrames] = useState(loadCollectFrames);
  const [measureSpeed, setMeasureSpeed] = useState(loadMeasureSpeed);
  const sync = useSyncStatus();
  const app = useAppVersion();

  useEffect(() => {
    window.shellApi
      .listWindows()
      .then(setWindows)
      .catch(() => setWindows([]));
  }, []);

  const lines: Record<SettingsPage, string> = {
    game: gameLine(windows, loadWindowName(), loadTemplate() !== null),
    alerts: alertsLine(WATCH_SOUNDS.find((s) => s.id === soundId)?.label ?? null, volume),
    appearance: THEMES.find((t) => t.id === theme)?.label ?? '',
    sync: syncLine(sync),
    about: aboutLine(
      app.shellInfo?.version ?? null,
      app.update.kind === 'ready' ? app.update.version : null,
    ),
    developer: developerLine(collectFrames, measureSpeed),
  };

  return (
    <div className="settings">
      <div className="settings-side">
        <h2 id="settings-title">Settings</h2>
        <nav className="settings-menu" aria-labelledby="settings-title">
          {SETTINGS_PAGES.map(({ id, label }) => (
            <button
              key={id}
              className={id === 'developer' ? 'settings-tab apart' : 'settings-tab'}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => setPage(id)}
            >
              <span className="settings-tab-name">{label}</span>
              <span className="settings-tab-line num">{lines[id]}</span>
            </button>
          ))}
        </nav>
      </div>

      <section className="settings-page" aria-labelledby="settings-page-title">
        <h3 id="settings-page-title">{SETTINGS_PAGES.find(({ id }) => id === page)?.label}</h3>
        {page === 'game' ? <GameSettings windows={windows} onSetup={onSetup} /> : null}
        {page === 'alerts' ? (
          <AlertSettings
            soundId={soundId}
            volume={volume}
            onSound={setSoundId}
            onVolume={setVolume}
          />
        ) : null}
        {page === 'appearance' ? <AppearanceSettings theme={theme} onTheme={setTheme} /> : null}
        {page === 'sync' ? <SyncSettings status={sync} /> : null}
        {page === 'about' ? <AboutSettings {...app} /> : null}
        {page === 'developer' ? (
          <DeveloperSettings
            shellInfo={app.shellInfo}
            collectFrames={collectFrames}
            measureSpeed={measureSpeed}
            onCollectFrames={setCollectFrames}
            onMeasureSpeed={setMeasureSpeed}
          />
        ) : null}
      </section>
    </div>
  );
}
