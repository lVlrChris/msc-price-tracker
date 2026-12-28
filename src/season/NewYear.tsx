import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CloseIcon } from '../ui/icons';
import {
  loadGreeted,
  loadHidden,
  newYearSeason,
  nextTick,
  saveGreeted,
  saveHidden,
  signText,
} from './new-year';
import { runPixelCanvas } from './pixel-canvas';
import { createScene } from './scene';
import { createShow } from './show';
import './new-year.css';

// The New Year's theme: a small MapleStory-like map along the main window's foot from 27 December
// to 3 January, and fireworks over the window when the year begins. It shows by itself, whichever
// colour theme is on, and its close button puts it away until the next New Year.
export function NewYear() {
  const [now, setNow] = useState(() => new Date());
  const [hiddenYear, setHiddenYear] = useState<number | null>(null);
  const season = newYearSeason(now);

  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), nextTick(now));
    return () => clearTimeout(timer);
  }, [now]);

  if (!season || hiddenYear === season.year || loadHidden(season.year)) return null;

  return (
    <Strip
      key={String(season.arrived)} // a new strip at midnight, which greets the year
      text={signText(season, now)}
      year={season.year}
      arrived={season.arrived}
      onHide={() => {
        saveHidden(season.year);
        setHiddenYear(season.year);
      }}
    />
  );
}

type StripProps = { text: string; year: number; arrived: boolean; onHide: () => void };

function Strip({ text, year, arrived, onHide }: StripProps) {
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const focused = useSyncExternalStore(onFocusChange, () => document.hasFocus());
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene] = useState(createScene);
  // The year is greeted once: at midnight, or the first time the app opens after it.
  const [showing, setShowing] = useState(() => arrived && !loadGreeted(year));

  // It holds still while you're in another window, so nothing moves beside the game.
  const running = focused && !still;
  useEffect(
    () => runPixelCanvas(canvas.current!, { scale: 2, fps: 12, running, draw: scene }),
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

  return (
    <aside className="new-year" aria-label="New Year">
      <canvas ref={canvas} className="new-year-scene" aria-hidden />
      {still ? (
        <span className="new-year-sign">{text}</span>
      ) : (
        <button
          className="new-year-sign"
          title={showing ? 'Stop the fireworks' : 'Set off fireworks'}
          onClick={() => (showing ? endShow() : setShowing(true))}
        >
          {text}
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
      {showing && !still ? <Show year={year} levelUp={arrived} onDone={endShow} /> : null}
    </aside>
  );
}

type ShowProps = { year: number; levelUp: boolean; onDone: () => void };

// Clicks go through it, so the app stays usable underneath.
function Show({ year, levelUp, onDone }: ShowProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(
    () =>
      runPixelCanvas(canvas.current!, {
        scale: 3,
        fps: 30,
        running: true,
        draw: createShow(year, levelUp, onDone),
      }),
    [year, levelUp, onDone],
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
