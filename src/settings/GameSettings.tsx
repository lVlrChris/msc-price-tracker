import { useState } from 'react';
import type { CaptureSource } from '../../shared/types';
import { GAME_FOCUS_MODES, loadGameFocus, saveGameFocus } from '../game/game-focus';
import {
  findWindow,
  loadOverlayOn,
  loadTemplate,
  loadWindowName,
  saveOverlayOn,
} from '../game/scan-settings';
import type { SetupStep } from '../game/ScanSetup';

type Props = {
  windows: CaptureSource[] | null; // null while they're being listed
  onSetup: (step: SetupStep) => void;
};

// Settings → Game: the game window, the shop calibration, what switching to the game does,
// and the marks on the game.
// Scan asks for the first two on its own when they're missing; here you can change them any time.
export function GameSettings({ windows, onSetup }: Props) {
  const windowName = loadWindowName();
  const calibrated = loadTemplate() !== null;
  const [gameFocus, setGameFocus] = useState(loadGameFocus);
  const [overlayOn, setOverlayOn] = useState(loadOverlayOn);
  const gameOpen = windows === null ? null : findWindow(windows, windowName) !== null;

  return (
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
          <span className="setting-value">{calibrated ? 'Calibrated' : 'Not calibrated yet'}</span>
          <span className="setting-help">
            Redo it when shops stop being found, e.g. after changing the game's resolution.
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

      <div className="setting">
        <dt>
          <label htmlFor="overlay-on">Overlay on game</label>
        </dt>
        <dd>
          <span className="checkbox-field">
            <input
              id="overlay-on"
              type="checkbox"
              checked={overlayOn}
              onChange={(e) => {
                setOverlayOn(e.target.checked);
                saveOverlayOn(e.target.checked);
              }}
            />
            <span className="setting-value">{overlayOn ? 'On' : 'Off'}</span>
          </span>
          <span className="setting-help">
            Marks shop rows on the game itself: cheap, watched, or not read well.
          </span>
        </dd>
      </div>
    </dl>
  );
}
