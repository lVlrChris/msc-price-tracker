import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CloseIcon } from '../ui/icons';
import { loadSceneArt, loadShowArt, type SceneArt, type ShowArt } from './art';
import {
  loadGreeted,
  loadHidden,
  newYearSeason,
  nextTick,
  saveGreeted,
  saveHidden,
} from './new-year';
import { runCanvas } from './run-canvas';
import { createScene } from './scene';
import { createShow } from './show';
import './new-year.css';

// The New Year's theme: a slice of the game's snowy town along the main window's foot from 27
// December to 3 January, and fireworks over the window when the year begins. It shows by itself,
// whichever colour theme is on, and its close button puts it away until the next New Year.
export function NewYear() {
  const [now, setNow] = useState(() => new Date());
  const [hiddenYear, setHiddenYear] = useState<number | null>(null);
  const season = newYearSeason(now);
  const year =
    season && hiddenYear !== season.year && !loadHidden(season.year) ? season.year : null;
  const wanted = year !== null;
  const scene = useArt(loadSceneArt, wanted, now);
  const show = useArt(loadShowArt, wanted, now);

  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), nextTick(now));
    return () => clearTimeout(timer);
  }, [now]);

  // Without its pictures (the first start, or offline) there is nothing to show yet.
  if (!season || !wanted || !scene) return null;

  return (
    <Strip
      key={String(season.arrived)} // a new strip at midnight, which greets the year
      sceneArt={scene}
      showArt={show}
      year={season.year}
      arrived={season.arrived}
      onHide={() => {
        saveHidden(season.year);
        setHiddenYear(season.year);
      }}
    />
  );
}

// Loads the pictures once they're wanted. After a failure, the next minute (`now`) tries again:
// what did arrive is kept, so only the rest is downloaded.
function useArt<Art>(load: () => Promise<Art>, wanted: boolean, now: Date): Art | null {
  const [art, setArt] = useState<Art | null>(null);
  const loading = useRef(false);
  useEffect(() => {
    if (!wanted || art || loading.current) return;
    loading.current = true;
    load()
      .then(setArt)
      .catch(() => {})
      .finally(() => (loading.current = false));
  }, [load, wanted, art, now]);
  return art;
}

type StripProps = {
  sceneArt: SceneArt;
  showArt: ShowArt | null;
  year: number;
  arrived: boolean;
  onHide: () => void;
};

function Strip({ sceneArt, showArt, year, arrived, onHide }: StripProps) {
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const focused = useSyncExternalStore(onFocusChange, () => document.hasFocus());
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene] = useState(() => createScene(sceneArt));
  // The year is greeted once: at midnight, or the first time the app opens after it.
  const [showing, setShowing] = useState(() => arrived && !loadGreeted(year));

  // It holds still while you're in another window, so nothing moves beside the game.
  const running = focused && !still;
  useEffect(
    () => runCanvas(canvas.current!, { scale: 1, fps: 30, running, draw: scene }),
    [scene, running],
  );

  const endShow = useCallback(() => {
    setShowing(false);
    if (arrived && document.hasFocus()) saveGreeted(year);
  }, [arrived, year]);

  // The greeting may have played while the window was minimised or behind the game, so it plays
  // again when you come to the window.
  useEffect(() => {
    if (!arrived) return;
    const greet = () => {
      if (!loadGreeted(year)) setShowing(true);
    };
    window.addEventListener('focus', greet);
    return () => window.removeEventListener('focus', greet);
  }, [arrived, year]);

  const picture = <canvas ref={canvas} aria-hidden />;
  return (
    <aside className="new-year" aria-label="New Year">
      {still ? (
        <div className="new-year-scene">{picture}</div>
      ) : (
        <button
          className="new-year-scene"
          title={showing ? 'Stop the fireworks' : 'Set off fireworks'}
          aria-label={showing ? 'Stop the fireworks' : 'Set off fireworks'}
          onClick={() => (showing ? endShow() : setShowing(true))}
        >
          {picture}
        </button>
      )}
      <button
        className="new-year-hide"
        title="Hide until next New Year"
        aria-label="Hide until next New Year"
        onClick={onHide}
      >
        <CloseIcon size={16} />
      </button>
      {showing && showArt && !still ? (
        <Show art={showArt} year={year} levelUp={arrived} onDone={endShow} />
      ) : null}
    </aside>
  );
}

type ShowProps = { art: ShowArt; year: number; levelUp: boolean; onDone: () => void };

// Clicks go through it, so the app stays usable underneath.
function Show({ art, year, levelUp, onDone }: ShowProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(
    () =>
      runCanvas(canvas.current!, {
        scale: 1,
        fps: 30,
        running: true,
        draw: createShow(art, year, levelUp, onDone),
      }),
    [art, year, levelUp, onDone],
  );
  return <canvas ref={canvas} className="new-year-show" aria-hidden />;
}

function onFocusChange(notify: () => void) {
  window.addEventListener('focus', notify);
  window.addEventListener('blur', notify);
  return () => {
    window.removeEventListener('focus', notify);
    window.removeEventListener('blur', notify);
  };
}

function useMedia(query: string) {
  const subscribe = useCallback(
    (notify: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
