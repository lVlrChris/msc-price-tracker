import { useEffect, useEffectEvent, useState, type CSSProperties } from 'react';
import type {
  CaptureFrame,
  CaptureSource,
  Region,
  ShopMatch,
  ShopTemplate,
} from '../../shared/types';
import { captureFrame } from './capture';
import { CheckIcon, CloseIcon, RefreshIcon, ScanIcon, StepIcon } from '../ui/icons';
import { loadImageData } from '../vision/image';
import { RegionSelector, type Box } from './RegionSelector';
import {
  findWindow,
  loadTemplate,
  loadWindowName,
  saveTemplate,
  saveWindowName,
} from './scan-settings';
import { findShop, makeShopTemplate, MATCH_THRESHOLD } from '../vision/template-match';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export type SetupStep = 'window' | 'calibrate';

// 'scan': asked for by Scan, which starts once it's done. 'settings': changing one thing.
export type SetupPurpose = 'scan' | 'settings';

type Props = {
  step: SetupStep;
  purpose: SetupPurpose;
  onCancel: () => void;
  onDone: () => void;
};

// Scan setup, in the main window: pick the game window, then teach the tracker what a
// shop looks like. Only the parts that are missing are asked for (see App.tsx).
export function ScanSetup({ step: firstStep, purpose, onCancel, onDone }: Props) {
  const [step, setStep] = useState(firstStep);
  const [source, setSource] = useState<CaptureSource | null>(null);
  // Picking the window leads on to calibrating only for a first scan.
  const thenCalibrate = purpose === 'scan' && firstStep === 'window' && !loadTemplate();
  const steps = thenCalibrate ? 2 : 1;

  const pickWindow = (picked: CaptureSource) => {
    saveWindowName(picked.name);
    setSource(picked);
    if (thenCalibrate || firstStep === 'calibrate') setStep('calibrate');
    else onDone();
  };

  return (
    <section className="setup" aria-labelledby="setup-title">
      <header className="setup-head">
        <h2 id="setup-title">
          {step === 'window' ? 'Which window is MapleStory?' : 'Teach it the shop window'}
        </h2>
        {steps === 2 ? (
          <span className="muted-text">Step {step === 'window' ? 1 : 2} of 2</span>
        ) : null}
        <button className="icon-button" onClick={onCancel} aria-label="Cancel">
          <CloseIcon size={18} />
        </button>
      </header>
      {step === 'window' ? (
        <WindowStep
          onPick={pickWindow}
          pickLabel={
            thenCalibrate || firstStep === 'calibrate'
              ? 'Next'
              : purpose === 'scan'
                ? 'Start scan'
                : 'Use this window'
          }
        />
      ) : (
        <CalibrateStep
          source={source}
          purpose={purpose}
          onPickWindow={() => setStep('window')}
          onDone={onDone}
        />
      )}
    </section>
  );
}

// Like picking a window to share on a call: every open window as a large preview.
function WindowStep({
  onPick,
  pickLabel,
}: {
  onPick: (source: CaptureSource) => void;
  pickLabel: string;
}) {
  const [windows, setWindows] = useState<CaptureSource[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showWindows = (found: CaptureSource[]) => {
    setWindows(found);
    setError(null);
    // Suggest the window used last time, or one that looks like the game.
    setChosen(
      (current) =>
        (found.some((w) => w.id === current) ? current : null) ??
        findWindow(found, loadWindowName())?.id ??
        found.find((w) => /maplestory/i.test(w.name))?.id ??
        null,
    );
  };
  const showError = (err: unknown) => setError(errorText(err));
  const refresh = () => window.shellApi.listWindows().then(showWindows, showError);

  // useEffectEvent: the effect runs once, on mount, yet calls the latest `showWindows`
  // without listing it as a dependency (a new function every render would rerun it).
  const showFirstWindows = useEffectEvent(showWindows);
  useEffect(() => {
    window.shellApi.listWindows().then(showFirstWindows, (err) => setError(errorText(err)));
  }, []);

  const picked = windows?.find((w) => w.id === chosen) ?? null;

  return (
    <div className="setup-body">
      <p className="muted-text">
        Run MapleStory in a window and pick it here. The tracker only looks at it; it never clicks
        or types in the game.
      </p>
      {error ? <p className="error">Couldn't list the open windows: {error}</p> : null}
      {windows === null ? (
        <div className="window-grid skeleton" aria-busy="true" aria-label="Listing open windows">
          {[0, 1, 2].map((i) => (
            <div key={i} className="ghost-window" style={{ '--i': i } as CSSProperties}>
              <span className="ghost-tile" />
              <span className="ghost-line" />
            </div>
          ))}
        </div>
      ) : windows.length === 0 ? (
        <p>No windows found. Start MapleStory in windowed mode, then refresh.</p>
      ) : (
        <ul className="window-grid" role="listbox" aria-label="Open windows">
          {windows.map((w) => (
            <li key={w.id}>
              <button
                role="option"
                aria-selected={w.id === chosen}
                className="window-tile"
                onClick={() => setChosen(w.id)}
                onDoubleClick={() => onPick(w)}
              >
                <span className="window-preview">
                  <img src={w.thumbnail} alt="" />
                  {w.id === chosen ? (
                    <span className="window-tick">
                      <CheckIcon size={16} />
                    </span>
                  ) : null}
                </span>
                <span className="window-title" title={w.name}>
                  {w.name}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="setup-actions">
        <button onClick={refresh}>
          <RefreshIcon size={16} /> Refresh
        </button>
        <button className="next" onClick={() => picked && onPick(picked)} disabled={!picked}>
          {pickLabel}
        </button>
      </div>
    </div>
  );
}

type CalibrateProps = {
  source: CaptureSource | null; // null when only recalibrating: use the remembered window
  purpose: SetupPurpose;
  onPickWindow: () => void;
  onDone: () => void;
};

type Test =
  | { state: 'idle' }
  | { state: 'testing' }
  | { state: 'done'; template: ShopTemplate; match: ShopMatch }
  | { state: 'failed'; message: string };

function CalibrateStep({ source: given, purpose, onPickWindow, onDone }: CalibrateProps) {
  const [source, setSource] = useState<CaptureSource | null>(given);
  const [frame, setFrame] = useState<CaptureFrame | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shopArea, setShopArea] = useState<Region | null>(null);
  const [anchorArea, setAnchorArea] = useState<Region | null>(null);
  const [test, setTest] = useState<Test>({ state: 'idle' });

  const capture = async (from: CaptureSource) => {
    setCapturing(true);
    try {
      setFrame(await captureFrame(from.id));
      setShopArea(null);
      setAnchorArea(null);
      setTest({ state: 'idle' });
      setError(null);
    } catch (err) {
      setError(`Couldn't capture ${from.name}: ${errorText(err)}`);
    } finally {
      setCapturing(false);
    }
  };

  // On open: a first capture of the picked window, or (when only recalibrating) of the
  // one from last time.
  const begin = useEffectEvent((from: CaptureSource | null) => {
    if (!from) return onPickWindow();
    setSource(from);
    void capture(from);
  });
  useEffect(() => {
    const from = given
      ? Promise.resolve(given)
      : window.shellApi.listWindows().then((windows) => findWindow(windows, loadWindowName()));
    from.then(begin, (err) => setError(errorText(err)));
  }, [given]);

  // With both boxes drawn, build the template and try it on a fresh capture: the same
  // check every scan makes, so you know it works before you start.
  const runTest = async (shop: Region, anchor: Region) => {
    if (!frame || !source) return;
    setTest({ state: 'testing' });
    try {
      const template = await makeShopTemplate(frame.image, shop, anchor);
      const fresh = await captureFrame(source.id);
      setTest({
        state: 'done',
        template,
        match: await findShop(await loadImageData(fresh.image), template),
      });
    } catch (err) {
      setTest({ state: 'failed', message: errorText(err) });
    }
  };

  const onDraw = (region: Region) => {
    if (!shopArea) {
      setShopArea(region);
    } else {
      setAnchorArea(region);
      void runTest(shopArea, region);
    }
  };

  const redo = () => {
    setShopArea(null);
    setAnchorArea(null);
    setTest({ state: 'idle' });
  };

  const found = test.state === 'done' && test.match.score >= MATCH_THRESHOLD;
  const saveAndStart = () => {
    if (test.state !== 'done' || !found) return;
    saveTemplate(test.template);
    onDone();
  };

  const boxes: Box[] = [];
  if (shopArea) boxes.push({ region: shopArea, className: 'region-box' });
  if (anchorArea) boxes.push({ region: anchorArea, className: 'region-box anchor' });

  const instructions: { done: boolean; text: React.ReactNode }[] = [
    {
      done: frame !== null,
      text: (
        <>
          Open any player shop in the game, then{' '}
          <button
            className="link"
            onClick={() => source && capture(source)}
            disabled={capturing || !source}
          >
            capture it again
          </button>
          .
        </>
      ),
    },
    { done: shopArea !== null, text: 'Drag a box around the whole shop, on the capture.' },
    {
      done: anchorArea !== null,
      text: 'Drag a small box around a part that never changes, like the BUY ITEM and LEAVE STORE buttons.',
    },
  ];

  return (
    <div className="setup-body calibrate-grid">
      <div className="calibrate-steps">
        <ol className="instructions">
          {instructions.map(({ done, text }, i) => (
            <li key={i} className={done ? 'done' : undefined}>
              {done ? <CheckIcon size={18} /> : <StepIcon size={18} />}
              <span>{text}</span>
            </li>
          ))}
        </ol>

        <p className="test-line" aria-live="polite">
          {test.state === 'idle' ? (
            <span className="muted-text">The test runs when both boxes are drawn.</span>
          ) : null}
          {test.state === 'testing' ? (
            <span className="muted-text">Testing on a fresh capture…</span>
          ) : null}
          {test.state === 'done' && found ? (
            <span className="test-ok">
              <CheckIcon size={16} /> Shop found in a fresh capture (match{' '}
              {test.match.score.toFixed(2)})
            </span>
          ) : null}
          {test.state === 'done' && !found ? (
            <span className="warn-text">
              Not found in a fresh capture (best match {test.match.score.toFixed(2)}). Keep the shop
              open and redo the boxes.
            </span>
          ) : null}
          {test.state === 'failed' ? (
            <span className="error">{test.message} Redo the boxes.</span>
          ) : null}
        </p>

        {error ? <p className="error">{error}</p> : null}

        <div className="setup-actions">
          <button onClick={redo} disabled={!shopArea}>
            Redo
          </button>
          <button className="primary" onClick={saveAndStart} disabled={!found}>
            {purpose === 'scan' ? (
              <>
                <ScanIcon size={16} /> Save &amp; start
              </>
            ) : (
              'Save calibration'
            )}
          </button>
        </div>
        <p className="small muted-text">
          Scanning {source ? <b className="window-name">{source.name}</b> : '…'}.{' '}
          <button className="link" onClick={onPickWindow}>
            Pick another window
          </button>
        </p>
      </div>

      <figure className="calibrate-frame">
        {frame ? (
          <RegionSelector frame={frame} boxes={boxes} onDraw={onDraw} />
        ) : (
          <div
            className={
              capturing ? 'frame-placeholder capturing muted-text' : 'frame-placeholder muted-text'
            }
          >
            {capturing ? 'Capturing the window…' : null}
          </div>
        )}
      </figure>
    </div>
  );
}
