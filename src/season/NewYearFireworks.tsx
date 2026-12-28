import { useEffect, useRef, useState } from 'react';
import { loadFireworks, playFireworks, type Firework } from './fireworks';
import { loadGreeted, newYearSeason, nextTick, saveGreeted } from './new-year';
import './new-year.css';

// Fireworks over the main window when the year begins: at midnight, or the first time you come to
// the app after it. Once a year, and the rest of the time there is nothing to see.
export function NewYearFireworks() {
  const [now, setNow] = useState(() => new Date());
  const [fireworks, setFireworks] = useState<Firework[] | null>(null);
  const season = newYearSeason(now);

  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), nextTick(now));
    return () => clearTimeout(timer);
  }, [now]);

  // Ready days before midnight. After a failure (offline), the next minute (`now`) tries again:
  // what did arrive is kept, so only the rest is downloaded.
  const wanted = season !== null && !loadGreeted(season.year);
  const loading = useRef(false);
  useEffect(() => {
    if (!wanted || fireworks || loading.current) return;
    loading.current = true;
    loadFireworks()
      .then(setFireworks)
      .catch(() => {})
      .finally(() => (loading.current = false));
  }, [wanted, fireworks, now]);

  if (!season?.arrived || !fireworks) return null;
  return <Show year={season.year} fireworks={fireworks} />;
}

function Show({ year, fireworks }: { year: number; fireworks: Firework[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(() => !loadGreeted(year));

  useEffect(() => {
    if (!playing) return;
    return playFireworks(canvas.current!, fireworks, () => {
      setPlaying(false);
      if (document.hasFocus()) saveGreeted(year);
    });
  }, [playing, fireworks, year]);

  // They may have played while the window was minimised or behind the game, so they play again when
  // you come to it.
  useEffect(() => {
    const greet = () => {
      if (!loadGreeted(year)) setPlaying(true);
    };
    window.addEventListener('focus', greet);
    return () => window.removeEventListener('focus', greet);
  }, [year]);

  return playing ? <canvas ref={canvas} className="new-year-fireworks" aria-hidden /> : null;
}
