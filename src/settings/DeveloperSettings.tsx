import { useState } from 'react';
import { saveCollectFrames, saveMeasureSpeed } from '../game/scan-settings';
import { DevPanel } from './DevPanel';

type Props = {
  collectFrames: boolean;
  measureSpeed: boolean;
  onCollectFrames: (collect: boolean) => void;
  onMeasureSpeed: (measure: boolean) => void;
};

// Settings → Developer: what the scan can record for working on the app, and a few checks.
export function DeveloperSettings({
  collectFrames,
  measureSpeed,
  onCollectFrames,
  onMeasureSpeed,
}: Props) {
  const [folderError, setFolderError] = useState<string | null>(null);

  return (
    <>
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
                  onCollectFrames(e.target.checked);
                  saveCollectFrames(e.target.checked);
                }}
              />
              <span className="setting-value">{collectFrames ? 'On' : 'Off'}</span>
            </span>
            <span className="setting-help">
              Saves a few whole game frames per scan, 1 to 2 MB each, with what the scan read from
              them. Applies from the next scan.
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
                  onMeasureSpeed(e.target.checked);
                  saveMeasureSpeed(e.target.checked);
                }}
              />
              <span className="setting-value">{measureSpeed ? 'On' : 'Off'}</span>
            </span>
            <span className="setting-help">
              Writes how long each scan step takes, about 10 MB an hour;{' '}
              <code>npm run timings</code> sums it up. Applies from the next scan.
            </span>
          </dd>
        </div>
      </dl>
      <DevPanel />
    </>
  );
}
