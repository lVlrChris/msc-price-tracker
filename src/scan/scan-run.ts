import type { Dispatch, SetStateAction } from 'react';
import type { CaptureSource, MinimapSize, ScanSession } from '../../shared/types';
import { createFrameKeeper } from '../game/frame-keeper';
import type { Game } from '../game/game';
import type { Place } from '../game/location';
import { loadCollectFrames, loadMeasureSpeed, loadTemplate } from '../game/scan-settings';
import { SLOW_PACE, type ScreenStatus } from '../game/screen-watcher';
import { createSellingJob, type SellingUi } from '../inventory/selling-job';
import { followOverlaySetting, showOverlay } from './overlay';
import { createShopReader, errorText, type ShopReaderUi } from './shop-reader';
import { createTestFrames, type TestFrames } from '../game/test-frames';

// The scan, while it's on screen: its session, and the jobs it runs on what the screen watcher
// sees (docs/game-panel-architecture.html). Selling and the shop reader are told about each look
// for a shop, test frames about each look. They start with the session, which opens with the
// scan's first look at the game and carries on each time the scan comes on screen again. The grid
// reader runs in either view (Game.grids): the scan attaches to it for its log, selling's
// tooltips and test frames.

export type Phase = 'starting' | 'scanning' | 'stopped' | 'ending';

// What the scan reports to the panel (all React state setters, in the end).
export type ScanUi = ShopReaderUi &
  SellingUi & {
    setSession: (session: ScanSession) => void;
    setNow: (now: Date) => void;
    setPhase: Dispatch<SetStateAction<Phase>>;
    setPlace: (place: Place) => void;
    setMinimapSize: (size: MinimapSize | null) => void; // as last seen; null when it isn't
  };

// Starts the scan; returns the way to stop it, once the look under way is done. It lives outside
// the component: it runs for minutes or hours and only reports to the screen through `ui`.
export function startScan(ui: ScanUi, game: Game): () => Promise<void> {
  const { screen, watcher: place, shops, grids } = game;
  if (!loadTemplate()) {
    ui.setProblem({ kind: 'not-calibrated' });
    ui.setPhase('stopped');
    return async () => {};
  }
  // Test data (Settings → Collect test frames) and how long each look takes (Settings → Measure
  // scan speed), for this whole stretch.
  const keeper = loadCollectFrames() ? createFrameKeeper() : null;
  const measure = loadMeasureSpeed();
  screen.setPace({ fast: true, wholeOnly: keeper !== null, measure });

  const stops: (() => void)[] = [];
  let stopped = false;
  let lost = false; // the window went missing at some point; say so when it's back
  let placeFailed = false;
  let starting = false;
  let frames: TestFrames | null = null;

  // The panel's one place watcher: where you are is known already when the scan comes on screen.
  ui.setPlace(place.current());
  let saidChannel: number | null = place.current().channel;
  stops.push(
    place.subscribe((next) => {
      ui.setPlace(next);
      if (next.channel !== null && next.channel !== saidChannel)
        ui.addLog(`Channel ${next.channel}`);
      if (!next.fadedFrom) saidChannel = next.channel;
    }),
  );

  stops.push(
    game.placeLog.onFilled((channel, shops) =>
      ui.addLog(`Channel ${channel} filled in for ${shops} ${shops === 1 ? 'shop' : 'shops'}`),
    ),
  );

  // One game panel is one session: it opens with the scan's first look at the game and closes
  // with the panel (Game.end, or main when the window closes). The jobs start with it.
  async function begin(source: CaptureSource) {
    if (starting) return;
    starting = true;
    shops.holdOpen(); // a shop that made the panel swap gets time to be found
    const carried = game.scan.session;
    let session: ScanSession;
    try {
      session = carried ?? (await window.shellApi.startSession(source.name));
    } catch (err) {
      // Without a session there is nothing to save to.
      ui.setProblem({ kind: 'error', message: `Can't start a session: ${errorText(err)}` });
      ui.setPhase('stopped');
      return;
    }
    game.scan.session = session;
    if (stopped) return;
    ui.setSession(session);
    ui.setNow(new Date());
    ui.setPhase('scanning');
    if (!carried) ui.addLog(`Scanning ${source.name}`);

    const selling = createSellingJob(ui);
    const reader = createShopReader({
      ui,
      session,
      place,
      shops,
      moment: (moment) => frames?.moment(moment),
    });
    if (keeper) {
      const testFrames = createTestFrames({
        keeper,
        session,
        place,
        shop: reader.reading,
        grids: grids.describe,
        addLog: ui.addLog,
      });
      frames = testFrames;
      stops.push(place.subscribe(testFrames.onPlace), screen.on('fade', testFrames.onFade));
    }
    stops.push(
      screen.on('shop', selling.onShop),
      screen.on('shop', reader.onShop),
      grids.attach({ addLog: ui.addLog, hover: selling.hover, frames: () => frames }),
      screen.on('status', (status) => {
        if (status.kind === 'lost') reader.lost();
      }),
      screen.on('looked', (fact) => {
        if (fact.lookedAround) ui.setMinimapSize(place.minimap()?.size ?? null);
        frames?.onLooked(fact);
        fact.timer
          ?.finish(fact.kind)
          .then((timing) => window.shellApi.recordLookTiming(session.id, timing))
          .catch(() => {}); // only measuring: never stops the scan
      }),
    );
  }

  const onStatus = (status: ScreenStatus) => {
    if (status.kind === 'lost') {
      frames?.lost();
      showOverlay(null);
      ui.setProblem({ kind: 'window-lost' });
      if (!lost) ui.addLog('Lost the game window', 'warn');
      lost = true;
    } else if (status.kind === 'frozen') {
      ui.setProblem({ kind: 'frozen' });
    } else if (status.kind === 'watching') {
      if (lost) ui.addLog('Found the game window again');
      lost = false;
      ui.setProblem(null);
      void begin(status.source);
    }
  };
  stops.push(
    screen.on('status', onStatus),
    screen.on('error', ({ source, error }) => {
      if (source === 'shop') {
        // One bad capture shouldn't end the scan: say so and try the next one.
        ui.setProblem({ kind: 'error', message: errorText(error) });
        ui.addLog(`Not saved: ${errorText(error)}`, 'error');
      } else if (source === 'place') {
        // Where you are is extra: failing to read it mustn't stop the scan.
        if (!placeFailed) ui.addLog(`Couldn't read the map: ${errorText(error)}`, 'warn');
        placeFailed = true;
      }
    }),
  );
  stops.push(followOverlaySetting());
  onStatus(screen.status()); // the screen watcher may be watching already

  return async () => {
    stopped = true;
    for (const stop of stops) stop();
    screen.setPace(SLOW_PACE);
    // A shop being read finishes first: its overlay is cleared after it, not before.
    await screen.idle();
    showOverlay(null);
    ui.setReadingShop(false);
    ui.setPhase((p) => (p === 'ending' ? p : 'stopped'));
  };
}
