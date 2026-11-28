import type { PanelMode, ScanSession } from '../shared/types';
import { createCaptureShare, type CaptureShare } from './capture';
import { createPlaceWatcher, type PlaceWatcher } from './place-watcher';
import { createShopWatcher, type ShopWatcher } from './shop-watcher';
import { createTrainingRun, type TrainingRun } from './training-run';

// What the game panel knows about the game for as long as it's open, whichever view it shows.
// A view is only a way of looking at it: swapping one for the other keeps the map and channel,
// training goes on, and the scan carries on in the same session.
export type Game = {
  capture: CaptureShare; // one capture of the game window, shared by the loops
  watcher: PlaceWatcher; // the map and channel
  shops: ShopWatcher; // whether a shop is open, whose and where
  training: TrainingRun; // runs the whole time
  // The scan's session and what it saved, kept across its stretches on screen. The session opens
  // with the scan's first look and closes with the panel.
  scan: { session: ScanSession | null; totals: { shops: number; rows: number } };
  showing: () => PanelMode; // the view on screen
  show: (mode: PanelMode) => void;
  // Starts training; `onShop` says a shop opened, for the panel to show the scan.
  start: (onShop: (open: boolean) => void) => void;
  // For End: stops training (saving it) and ends the scan's session.
  end: () => Promise<void>;
};

export function createGame(firstView: PanelMode): Game {
  let showing = firstView;
  const game: Game = {
    capture: createCaptureShare(),
    watcher: createPlaceWatcher(),
    shops: createShopWatcher(),
    training: createTrainingRun(),
    scan: { session: null, totals: { shops: 0, rows: 0 } },
    showing: () => showing,
    show(mode) {
      showing = mode;
    },
    start(onShop) {
      game.training.start({
        capture: game.capture,
        watcher: game.watcher,
        shops: game.shops,
        scanShowing: () => showing === 'scan',
        onShop,
      });
    },
    async end() {
      await game.training.stop();
      const session = game.scan.session;
      game.scan.session = null;
      if (session) await window.shellApi.endSession(session.id).catch(() => {}); // main ends it on close too
    },
  };
  return game;
}
