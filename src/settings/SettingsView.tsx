import { useEffect, useState } from 'react';
import type { CaptureSource, ShellInfo } from '../../shared/types';
import { DevPanel } from './DevPanel';
import { GAME_FOCUS_MODES, loadGameFocus, saveGameFocus } from '../game/game-focus';
import {
  findWindow,
  loadCollectFrames,
  loadMeasureSpeed,
  loadTemplate,
  loadWindowName,
  saveCollectFrames,
  saveMeasureSpeed,
} from '../game/scan-settings';
import type { SetupStep } from '../game/ScanSetup';
import { loadTheme, saveTheme, THEMES, toTheme } from './theme';
import {
  loadWatchSound,
  loadWatchVolume,
  playWatchSound,
  saveWatchSound,
  saveWatchVolume,
  WATCH_SOUNDS,
} from '../watchlist/watch-sound';

type Props = {
  onSetup: (step: SetupStep) => void;
};

// Settings: the game window and the shop calibration, the watchlist's sound, test data, and the app's
// version. Scan asks for the first two on its own when they're missing; here you can change them any time.
export function SettingsView({ onSetup }: Props) {
  const windowName = loadWindowName();
  const calibrated = loadTemplate() !== null;
  const [windows, setWindows] = useState<CaptureSource[] | null>(null);
  const [shellInfo, setShellInfo] = useState<ShellInfo | null>(null);
  const [theme, setTheme] = useState(loadTheme);
  const [gameFocus, setGameFocus] = useState(loadGameFocus);
  const [collectFrames, setCollectFrames] = useState(loadCollectFrames);
  const [measureSpeed, setMeasureSpeed] = useState(loadMeasureSpeed);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [soundId, setSoundId] = useState(() => loadWatchSound()?.id ?? 'off');
  const [volume, setVolume] = useState(loadWatchVolume);
  const sound = WATCH_SOUNDS.find((s) => s.id === soundId) ?? null;
  const percent = Math.round(volume * 100);

  useEffect(() => {
    window.shellApi
      .listWindows()
      .then(setWindows)
      .catch(() => setWindows([]));
  }, []);

  useEffect(() => {
    window.shellApi
      .getShellInfo()
      .then(setShellInfo)
      .catch(() => {}); // the row keeps its placeholder
  }, []);

  const gameOpen = windows === null ? null : findWindow(windows, windowName) !== null;

  return (
    <section className="settings" aria-labelledby="settings-title">
      <h2 id="settings-title">Settings</h2>

      <h3>Appearance</h3>
      <dl className="settings-list">
        <div className="setting">
          <dt>
            <label htmlFor="theme">Theme</label>
          </dt>
          <dd>
            <select
              id="theme"
              className="setting-select"
              value={theme}
              onChange={(e) => {
                const next = toTheme(e.target.value);
                setTheme(next);
                saveTheme(next);
              }}
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <span className="setting-help">{THEMES.find((t) => t.id === theme)?.help}</span>
          </dd>
        </div>
      </dl>

      <h3>Scanning</h3>
      <dl className="settings-list">
        <div className="setting">
          <dt>Game window</dt>
          <dd>
            <span className="setting-value">{windowName ?? 'Not picked yet'}</span>
            <span className="setting-help">
              {windowName === null
                ? 'Scan asks for it the first time.'
                : gameOpen === null
                  ? 'Checking whether it is open…'
                  : gameOpen
                    ? 'Open now.'
                    : 'Not open right now. Scan finds it again by this title.'}
            </span>
          </dd>
          <button onClick={() => onSetup('window')}>{windowName ? 'Change' : 'Pick window'}</button>
        </div>

        <div className="setting">
          <dt>Shop calibration</dt>
          <dd>
            <span className="setting-value">
              {calibrated ? 'Calibrated' : 'Not calibrated yet'}
            </span>
            <span className="setting-help">
              Recalibrate when shops stop being found, e.g. after changing the game's resolution.
            </span>
          </dd>
          <button onClick={() => onSetup('calibrate')} disabled={!windowName}>
            {calibrated ? 'Recalibrate' : 'Calibrate'}
          </button>
        </div>

        <div className="setting">
          <dt>
            <label htmlFor="game-focus">When the game comes to the front</label>
          </dt>
          <dd>
            <select
              id="game-focus"
              className="setting-select"
              value={gameFocus}
              onChange={(e) => {
                const next = GAME_FOCUS_MODES.find((m) => m.id === e.target.value)?.id;
                if (!next) return;
                setGameFocus(next);
                saveGameFocus(next);
              }}
            >
              {GAME_FOCUS_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <span className="setting-help">
              {GAME_FOCUS_MODES.find((m) => m.id === gameFocus)?.help}
            </span>
          </dd>
        </div>
      </dl>

      <h3>Watchlist</h3>
      <dl className="settings-list">
        <div className="setting">
          <dt>
            <label htmlFor="watch-sound">Alert sound</label>
          </dt>
          <dd>
            <select
              id="watch-sound"
              className="setting-select"
              value={soundId}
              onChange={(e) => {
                const id = e.target.value;
                setSoundId(id);
                saveWatchSound(id === 'off' ? null : id);
                // Picking one plays it, so you can go through the list by ear.
                playWatchSound(WATCH_SOUNDS.find((s) => s.id === id) ?? null, volume, {
                  restart: true,
                });
              }}
            >
              <option value="off">Off</option>
              {WATCH_SOUNDS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <span className="setting-help">
              Plays in the scan panel when a watched item is at or below your target. Sounds by
              Kenney (Interface Sounds, CC0).
            </span>
          </dd>
          <button
            onClick={() => playWatchSound(sound, volume, { restart: true })}
            disabled={!sound || volume === 0}
          >
            Play
          </button>
        </div>

        <div className="setting">
          <dt>
            <label htmlFor="watch-volume">Volume</label>
          </dt>
          <dd>
            <span className="range-field">
              <input
                id="watch-volume"
                type="range"
                min={0}
                max={100}
                step={5}
                value={percent}
                disabled={!sound}
                aria-valuetext={`${percent}%`}
                onChange={(e) => {
                  const next = Number(e.target.value) / 100;
                  setVolume(next);
                  saveWatchVolume(next);
                }}
                // Heard when you let go, not on every step while dragging.
                onPointerUp={() => playWatchSound(sound, volume, { restart: true })}
                onKeyUp={() => playWatchSound(sound, volume, { restart: true })}
              />
              <span className="setting-value num">{percent}%</span>
            </span>
            <span className="setting-help">
              {sound ? 'Applies from the next sound, also during a scan.' : 'The sound is off.'}
            </span>
          </dd>
        </div>
      </dl>

      <h3>Test data</h3>
      <dl className="settings-list">
        <div className="setting">
          <dt>
            <label htmlFor="collect-frames">Collect test frames</label>
          </dt>
          <dd>
            <span className="checkbox-field">
              <input
                id="collect-frames"
                type="checkbox"
                checked={collectFrames}
                onChange={(e) => {
                  setCollectFrames(e.target.checked);
                  saveCollectFrames(e.target.checked);
                }}
              />
              <span className="setting-value">{collectFrames ? 'On' : 'Off'}</span>
            </span>
            <span className="setting-help">
              Now and then saves a whole frame of the game with what the scan read from it, when a
              shop, the minimap, the channel list, a channel change, the inventory or storage is on
              screen. For turning into test fixtures. 1 to 2 MB each, a handful per scan. Applies
              from the next scan.
            </span>
            {folderError ? <span className="setting-help invalid">{folderError}</span> : null}
          </dd>
          <button
            onClick={() =>
              window.shellApi
                .openCapturesFolder()
                .then(() => setFolderError(null))
                .catch((err) =>
                  setFolderError(
                    `Couldn't open the folder: ${err instanceof Error ? err.message : err}`,
                  ),
                )
            }
          >
            Open folder
          </button>
        </div>
        <div className="setting">
          <dt>
            <label htmlFor="measure-speed">Measure scan speed</label>
          </dt>
          <dd>
            <span className="checkbox-field">
              <input
                id="measure-speed"
                type="checkbox"
                checked={measureSpeed}
                onChange={(e) => {
                  setMeasureSpeed(e.target.checked);
                  saveMeasureSpeed(e.target.checked);
                }}
              />
              <span className="setting-value">{measureSpeed ? 'On' : 'Off'}</span>
            </span>
            <span className="setting-help">
              Writes how long each step of the scan takes, from grabbing a frame to the panel
              showing it, to a file per scan. About 10 MB an hour. Sum it up with npm run timings.
              Applies from the next scan.
            </span>
          </dd>
        </div>
      </dl>

      <h3>About</h3>
      <dl className="settings-list">
        <div className="setting">
          <dt>Version</dt>
          <dd>
            <span className="setting-value num">{shellInfo?.version ?? '…'}</span>
            <span className="setting-help">
              {shellInfo === null
                ? 'Reading the version…'
                : shellInfo.packaged
                  ? 'New versions download on their own and install when you quit.'
                  : 'Running from source (npm run dev). Only the installed app updates itself.'}
            </span>
          </dd>
        </div>
      </dl>

      <details className="dev-details">
        <summary>Developer checks</summary>
        <DevPanel />
      </details>
    </section>
  );
}
