import { useEffect, useState } from 'react';
import type { ShellInfo } from '../../shared/types';
import { saveCollectFrames, saveMeasureSpeed } from '../game/scan-settings';
import { Confirm } from './Confirm';
import { errorText } from './error-text';
import { fileSize } from './file-size';

type Props = {
  shellInfo: ShellInfo | null;
  collectFrames: boolean;
  measureSpeed: boolean;
  onCollectFrames: (collect: boolean) => void;
  onMeasureSpeed: (measure: boolean) => void;
};

// Settings → Developer: what the scan can record for working on the app, and the
// versions it runs on.
export function DeveloperSettings({
  shellInfo,
  collectFrames,
  measureSpeed,
  onCollectFrames,
  onMeasureSpeed,
}: Props) {
  const [folderError, setFolderError] = useState<string | null>(null);
  const [size, setSize] = useState<number | null>(null); // of the kept frames, in bytes
  const [sizeError, setSizeError] = useState<string | null>(null);

  const measure = () =>
    window.shellApi
      .getKeptFramesSize()
      .then((bytes) => {
        setSize(bytes);
        setSizeError(null);
      })
      .catch((err) => setSizeError(`Couldn't tell how much is kept: ${errorText(err)}`));

  useEffect(() => void measure(), []);

  return (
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
          {sizeError ? (
            <span className="setting-help invalid">{sizeError}</span>
          ) : (
            <span className="setting-help num">
              {size === null ? 'Counting what is kept…' : `Kept now: ${fileSize(size)}.`}
            </span>
          )}
          {folderError ? <span className="setting-help invalid">{folderError}</span> : null}
        </dd>
        <div className="setting-actions">
          <button
            onClick={() =>
              window.shellApi
                .openCapturesFolder()
                .then(() => setFolderError(null))
                .catch((err) => setFolderError(`Couldn't open the folder: ${errorText(err)}`))
            }
          >
            Open folder
          </button>
          <Confirm
            label="Clear"
            question="Deletes every kept test frame for good."
            disabled={!size}
            onConfirm={() => window.shellApi.clearKeptFrames().finally(measure)}
          />
        </div>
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
            Writes how long each scan step takes, about 10 MB an hour; <code>npm run timings</code>{' '}
            sums it up. Applies from the next scan.
          </span>
        </dd>
      </div>
      <div className="setting">
        <dt>Versions</dt>
        <dd>
          <span className="num">
            {shellInfo
              ? `Electron ${shellInfo.electron} · Chrome ${shellInfo.chrome} · Node ${shellInfo.node} · ${shellInfo.platform}`
              : '…'}
          </span>
        </dd>
      </div>
    </dl>
  );
}
