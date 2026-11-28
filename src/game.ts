import type { PanelMode, ScanSession } from '../shared/types';
import { createCaptureShare, type CaptureShare } from './capture';
import { createPlaceWatcher, type PlaceWatcher } from './place-watcher';
import { createScreenWatcher, type ScreenWatcher } from './screen-watcher';
import { createShopWatcher, type ShopWatcher } from './shop-watcher';
import { createTrainingRun, type TrainingRun } from './training-run';

// What the game panel knows about the game for as long as it's open, whichever view it shows.
// A view is only a way of looking at it: swapping one for the other keeps the map and channel,
// training goes on, and the scan carries on in the same session.
export type Game = {
  capture: CaptureShare; // one capture of the game window
  watcher: PlaceWatcher; // the map and channel
  shops: ShopWatcher; // whether a shop is open, whose and where
  // The one look at the game: grabs the frames and tells each job what's on screen.
  screen: ScreenWatcher;
  training: TrainingRun; // runs the whole time
  // The scan's session and what it saved, kept across its stretches on screen. The session opens
  // with the scan's first look and closes with the panel.
  scan: { session: ScanSession | null; totals: { shops: number; rows: number } };
  showing: () => PanelMode; // the view on screen
  show: (mode: PanelMode) => void;
  // Starts looking at the game, and training. `onShop` says whether a shop is open, yours or
  // another's, after each look for one: the panel shows the scan while one is.
  start: (onShop: (open: boolean) => void) => void;
  // Stops looking and training (saving it), for closing the panel.
  stop: () => Promise<void>;
  // For End: stops, then ends the scan's session.
  end: () => Promise<void>;
};

export function createGame(firstView: PanelMode): Game {
  let showing = firstView;
  let stopShops: (() => void) | null = null;
  const capture = createCaptureShare();
  const watcher = createPlaceWatcher();
  const shops = createShopWatcher();
  const game: Game = {
    capture,
    watcher,
    shops,
    screen: createScreenWatcher({ capture, place: watcher, shops }),
    training: createTrainingRun(),
    scan: { session: null, totals: { shops: 0, rows: 0 } },
    showing: () => showing,
    show(mode) {
      showing = mode;
    },
    start(onShop) {
      stopShops ??= game.screen.on('shop', ({ sighting }) => onShop(sighting.open));
      game.training.start({ screen: game.screen, watcher: game.watcher });
      game.screen.start();
    },
    async stop() {
      stopShops?.();
      stopShops = null;
      // The look under way first: a shop being read is saved in the session it was read in.
      await game.screen.stop();
      await game.training.stop();
    },
    async end() {
      await game.stop();
      const session = game.scan.session;
      game.scan.session = null;
      if (session) await window.shellApi.endSession(session.id).catch(() => {}); // main ends it on close too
    },
  };
  return game;
}
