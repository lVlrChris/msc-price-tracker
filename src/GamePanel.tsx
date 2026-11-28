import { useCallback, useEffect, useState } from 'react';
import type { PanelMode } from '../shared/types';
import { createGame } from './game';
import { isMarket } from './location';
import { ScanPanel } from './ScanPanel';
import { TrainingPanel } from './TrainingPanel';

// The game panel: the window beside the game. It follows what you do there, with no buttons to
// press: in the Free Market, or with a shop open anywhere, it reads shops; otherwise it shows your
// training. What it knows about the game (the map and channel, your training, the scan's session)
// lives in one `Game` for as long as the panel is open, so swapping the view loses nothing. A map
// it can't read (the minimap hidden, or at the size that hides the name) changes nothing.

const MODE_KEY = 'gamePanelMode';

// Until a map is read, the view you had last: you usually open the panel where you left off.
function loadMode(): PanelMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'training' ? 'training' : 'scan';
  } catch {
    return 'scan';
  }
}

function saveMode(mode: PanelMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Only a guess for next time.
  }
}

export function GamePanel() {
  const [lastMode] = useState(loadMode);
  const [game] = useState(() => createGame(lastMode));
  const [market, setMarket] = useState<boolean | null>(null); // null until a map is read
  const [shopOpen, setShopOpen] = useState(false);

  const mode: PanelMode =
    shopOpen || market === true ? 'scan' : market === false ? 'training' : lastMode;
  useEffect(() => {
    game.show(mode);
    saveMode(mode);
  }, [game, mode]);

  // The same function for the panel's whole life: the scan's loop keeps the one it started with.
  const onShop = useCallback((open: boolean) => setShopOpen(open), []);

  // Training runs from the panel opening to it closing, whichever view shows. The timeout matters
  // in development: StrictMode mounts, unmounts and mounts again right away, and only the second
  // mount's timer survives to start it.
  useEffect(() => {
    const unsubscribe = game.watcher.subscribe((place) => {
      if (place.map) setMarket(isMarket(place.map));
    });
    const timer = setTimeout(() => game.start(onShop), 0);
    return () => {
      unsubscribe();
      clearTimeout(timer);
      void game.training.stop();
    };
  }, [game, onShop]);

  return mode === 'scan' ? (
    <ScanPanel game={game} onShop={onShop} />
  ) : (
    <TrainingPanel game={game} />
  );
}
