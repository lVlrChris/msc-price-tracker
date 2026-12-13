import { useCallback, useEffect, useState } from 'react';
import type { ItemRef } from '../shared/types';
import type { SetupPurpose, SetupStep } from './game/ScanSetup';

export type Tab = 'prices' | 'watchlist' | 'inventory' | 'crafting' | 'sessions' | 'settings';
export type View = Tab | { setup: SetupStep; purpose: SetupPurpose };

// One stop in the window's back/forward history.
export type Place = {
  view: View;
  // An item the scan panel or the Watchlist asked to open. Each request gets a new number:
  // as PricesView's key, it starts the view over on that item, even when it's the item already shown.
  opened: { item: ItemRef; request: number } | null;
};

const START: Place = { view: 'prices', opened: null };

// What going from one place to another does to the history. Setup counts as one stop,
// whichever step it's on, so leaving it never lands on an earlier step.
export function historyMove(from: Place, to: Place): 'none' | 'push' | 'replace' {
  if (JSON.stringify(from) === JSON.stringify(to)) return 'none';
  return typeof from.view === 'object' && typeof to.view === 'object' ? 'replace' : 'push';
}

// The history holds the current place, not just React, so the listeners App sets up once
// read the latest place rather than the one from their first render.
function currentPlace(): Place {
  return (window.history.state as Place | null) ?? START;
}

// The mouse's back and forward buttons move through the window's history by themselves
// (Chromium does that, as do history.back() and history.forward()); `popstate` says they did.
export function usePlace() {
  const [place, setPlace] = useState(currentPlace);

  useEffect(() => {
    const onPopState = () => setPlace(currentPlace());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const go = useCallback((update: (from: Place) => Place) => {
    const from = currentPlace();
    const to = update(from);
    const move = historyMove(from, to);
    if (move === 'none') return;
    if (move === 'push') window.history.pushState(to, '');
    else window.history.replaceState(to, '');
    setPlace(to);
  }, []);

  return [place, go] as const;
}
