import type { Dispatch, SetStateAction } from 'react';
import type { CaptureSource, MinimapSize, ScanSession } from '../shared/types';
import { createFrameKeeper } from './frame-keeper';
import type { Game } from './game';
import { createGridJob, type GridJob } from './grid-job';
import type { Place } from './location';
import { loadCollectFrames, loadMeasureSpeed, loadTemplate } from './scan-settings';
import { SLOW_PACE, type ScreenStatus } from './screen-watcher';
import { createSellingJob, type SellingUi } from './selling-job';
import { createShopReader, errorText, showOverlay, type ShopReaderUi } from './shop-reader';
import { createTestFrames, type TestFrames } from './test-frames';

// The scan, while it's on screen: its session, and the jobs it runs on what the screen watcher
// sees (docs/game-panel-architecture.html). Selling and the shop reader are told about each look
// for a shop, the grid reader about the open windows, test frames about each look. They start
// with the session, which opens with the scan's first look at the game and carries on each time
// the scan comes on screen again.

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
  const { screen, watcher: place, shops } = game;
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
  let grids: GridJob | null = null;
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
    const gridJob = createGridJob({
      addLog: ui.addLog,
      hover: selling.hover,
      frames: () => frames,
    });
    grids = gridJob;
    if (keeper) {
      const testFrames = createTestFrames({
        keeper,
        session,
        place,
        shop: reader.reading,
        grids: gridJob.describe,
        addLog: ui.addLog,
      });
      frames = testFrames;
      stops.push(place.subscribe(testFrames.onPlace), screen.on('fade', testFrames.onFade));
    }
    stops.push(
      screen.on('shop', selling.onShop),
      screen.on('shop', reader.onShop),
      screen.on('windows', gridJob.onWindows),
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
      } else if (source === 'windows') {
        grids?.failed(error);
      }
    }),
  );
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
