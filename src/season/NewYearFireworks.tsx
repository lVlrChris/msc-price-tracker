import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { loadFireworks, playMouse, playSky, type Firework } from './fireworks';
import { isNewYear } from './new-year';
import './new-year.css';

// In the days around New Year: small fireworks in the title bar now and then, and little surprises
// at the mouse. They come and go by the date, so there is nothing to switch on.
export function NewYearFireworks() {
  const [now, setNow] = useState(() => new Date());
  const [fireworks, setFireworks] = useState<Firework[] | null>(null);
  const focused = useSyncExternalStore(onFocusChange, () => document.hasFocus());
  const sky = useRef<HTMLCanvasElement>(null);
  const mouse = useRef<HTMLCanvasElement>(null);
  const season = isNewYear(now);

  // The date can change while the app stays open.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // After a failure (offline), the next minute (`now`) tries again: what did arrive is kept, so
  // only the rest is downloaded.
  const loading = useRef(false);
  useEffect(() => {
    if (!season || fireworks || loading.current) return;
    loading.current = true;
    loadFireworks()
      .then(setFireworks)
      .catch(() => {})
      .finally(() => (loading.current = false));
  }, [season, fireworks, now]);

  // Only while you're in this window, so nothing moves beside the game.
  useEffect(() => {
    if (!season || !fireworks || !focused) return;
    const endSky = playSky(sky.current!, fireworks);
    const endMouse = playMouse(mouse.current!, fireworks);
    return () => {
      endSky();
      endMouse();
    };
  }, [season, fireworks, focused]);

  if (!season) return null;
  return (
    <>
      <canvas ref={sky} className="new-year-fireworks new-year-sky" aria-hidden />
      {/* Outside the title bar, whose layer sits under the listing drawer. */}
      {createPortal(
        <canvas ref={mouse} className="new-year-fireworks new-year-mouse" aria-hidden />,
        document.body,
      )}
    </>
  );
}

function onFocusChange(notify: () => void) {
  window.addEventListener('focus', notify);
  window.addEventListener('blur', notify);
  return () => {
    window.removeEventListener('focus', notify);
    window.removeEventListener('blur', notify);
  };
}
