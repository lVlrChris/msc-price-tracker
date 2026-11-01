import { useEffect, useState } from 'react'
import type { CaptureSource } from '../shared/types'
import { DevPanel } from './DevPanel'
import {
  findWindow,
  isValidInterval,
  loadInterval,
  loadKeepCaptures,
  loadTemplate,
  loadWindowName,
  MAX_INTERVAL_S,
  MIN_INTERVAL_S,
  saveInterval,
  saveKeepCaptures,
} from './scan-settings'
import type { SetupStep } from './ScanSetup'

type Props = {
  onSetup: (step: SetupStep) => void
}

// Settings: the game window, the shop calibration and the scan interval. Scan asks for
// the first two on its own when they're missing; here you can change them any time.
export function SettingsView({ onSetup }: Props) {
  const windowName = loadWindowName()
  const calibrated = loadTemplate() !== null
  const [windows, setWindows] = useState<CaptureSource[] | null>(null)
  const [intervalText, setIntervalText] = useState(() => String(loadInterval()))
  const [keepCaptures, setKeepCaptures] = useState(loadKeepCaptures)
  const [folderError, setFolderError] = useState<string | null>(null)

  useEffect(() => {
    window.shellApi
      .listWindows()
      .then(setWindows)
      .catch(() => setWindows([]))
  }, [])

  const gameOpen = windows === null ? null : findWindow(windows, windowName) !== null
  const seconds = Number(intervalText.replace(',', '.'))
  const intervalValid = isValidInterval(seconds)

  return (
    <section className="settings" aria-labelledby="settings-title">
      <h2 id="settings-title">Settings</h2>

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
            <span className="setting-value">{calibrated ? 'Calibrated' : 'Not calibrated yet'}</span>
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
            <label htmlFor="interval">Look every</label>
          </dt>
          <dd>
            <span className="interval-field">
              <input
                id="interval"
                // A text input keeps half-typed numbers like "0." as you type them; a number
                // input reports those as "" and React would reset the box to 0.
                type="text"
                inputMode="decimal"
                value={intervalText}
                aria-invalid={!intervalValid}
                aria-describedby="interval-help"
                onChange={(e) => {
                  setIntervalText(e.target.value)
                  const next = Number(e.target.value.replace(',', '.'))
                  // A running scan picks this up straight away.
                  if (isValidInterval(next)) saveInterval(next)
                }}
              />
              seconds
            </span>
            <span id="interval-help" className={intervalValid ? 'setting-help' : 'setting-help invalid'}>
              {intervalValid
                ? 'Shorter catches more of a quick scroll; longer leaves the game more room.'
                : `Between ${MIN_INTERVAL_S} and ${MAX_INTERVAL_S} seconds. Still using ${loadInterval()} s.`}
            </span>
          </dd>
        </div>
      </dl>

      <h3>Test data</h3>
      <dl className="settings-list">
        <div className="setting">
          <dt>
            <label htmlFor="keep-captures">Keep captures</label>
          </dt>
          <dd>
            <span className="checkbox-field">
              <input
                id="keep-captures"
                type="checkbox"
                checked={keepCaptures}
                onChange={(e) => {
                  setKeepCaptures(e.target.checked)
                  saveKeepCaptures(e.target.checked)
                }}
              />
              <span className="setting-value">{keepCaptures ? 'On' : 'Off'}</span>
            </span>
            <span className="setting-help">
              Saves every new shop capture with what was read from it, to turn into OCR test fixtures. About
              200 KB each. Applies from the next scan.
            </span>
            {folderError ? <span className="setting-help invalid">{folderError}</span> : null}
          </dd>
          <button
            onClick={() =>
              window.shellApi
                .openCapturesFolder()
                .then(() => setFolderError(null))
                .catch((err) => setFolderError(`Couldn't open the folder: ${err instanceof Error ? err.message : err}`))
            }
          >
            Open folder
          </button>
        </div>
      </dl>

      <details className="dev-details">
        <summary>Developer checks</summary>
        <DevPanel />
      </details>
    </section>
  )
}
