import type { FrameMoment, FrameReadings, ScanSession } from '../../shared/types';
import type { FrameKeeper } from './frame-keeper';
import type { OpenWindows } from '../vision/grid-watcher';
import type { Place } from './location';
import type { ChannelList } from '../vision/place-reading';
import type { PlaceWatcher } from '../vision/place-watcher';
import type { Facts } from './screen-watcher';
import { errorText, type LogTone } from '../scan/shop-reader';

// Test data (Settings → Collect test frames): whole frames kept at moments worth testing, with
// what the scan read in them. The jobs say what a look saw (a new shop, a map named); the frame
// is offered once the look is over. Grid reads end later, and offer their frames themselves.

// After a fade, how long until a frame of where it led is kept: the game fades back in, and the
// minimap draws its name a moment later.
const FADE_SETTLE_MS = 2000;

export type TestFrames = {
  moment: (moment: FrameMoment) => void; // this look saw it
  offer: (pixels: ImageData, at: Date, seen: FrameMoment[], slotTooltip?: string | null) => void;
  onFade: (fact: Facts['fade']) => void;
  onLooked: (fact: Facts['looked']) => void;
  onPlace: (place: Place) => void;
  lost: () => void; // the game window went
};

export function createTestFrames(deps: {
  keeper: FrameKeeper;
  session: ScanSession;
  place: PlaceWatcher;
  shop: () => FrameReadings['shop']; // the open shop as last read
  // What was open in a frame, and the grids read there.
  grids: (pixels: ImageData) => { windows: OpenWindows; grids: FrameReadings['grids'] };
  addLog: (text: string, tone?: LogTone) => void;
}): TestFrames {
  const { keeper, session, place } = deps;
  let moments: FrameMoment[] = []; // the look under way's
  let channelList: ChannelList | null = null; // as the last look read it
  let keptMap: string | null = place.current().map?.rawName ?? null; // the map last named, as read
  let beforeFade: { pixels: ImageData; capturedAt: Date } | null = null; // the last clear frame
  let fading = false;
  let settleAt: number | null = null; // when to keep a frame of where a fade led
  let keepFailed = false;

  const offer: TestFrames['offer'] = (pixels, at, seen, slotTooltip = null) => {
    if (seen.length === 0) return;
    const { map, channel } = place.current();
    const { windows, grids } = deps.grids(pixels);
    keeper
      .offer(pixels, seen, () => ({
        sessionId: session.id,
        capturedAt: at,
        readings: {
          shop: deps.shop(),
          place: { map, channel },
          minimap: place.minimap(),
          channelList,
          windows,
          grids,
          slotTooltip,
        },
      }))
      .then(
        (kept) => {
          keepFailed = false;
          if (kept.length > 0) deps.addLog(`Kept a test frame: ${kept.join(', ')}`);
        },
        (err: unknown) => {
          if (!keepFailed) deps.addLog(`Couldn't keep a test frame: ${errorText(err)}`, 'warn');
          keepFailed = true;
        },
      );
  };

  return {
    moment(moment) {
      moments.push(moment);
    },
    offer,
    onFade() {
      // What led to it, for test data: the channel list, a portal. Readers can miss those, so
      // this doesn't depend on any of them.
      if (!fading && beforeFade) offer(beforeFade.pixels, beforeFade.capturedAt, ['before-fade']);
      fading = true;
      beforeFade = null;
    },
    onLooked({ frame, kind, lookedAround, channelList: list }) {
      const seen = moments;
      moments = [];
      if (frame.area || kind === 'frozen' || kind === 'fade') return;
      if (fading) settleAt = Date.now() + FADE_SETTLE_MS;
      fading = false;
      if (settleAt !== null && Date.now() >= settleAt) {
        seen.unshift('after-fade');
        settleAt = null;
      }
      beforeFade = { pixels: frame.pixels, capturedAt: frame.capturedAt };
      if (lookedAround) {
        // Opened, or another channel selected in it.
        if (list && (!channelList || list.selected !== channelList.selected)) {
          seen.push('channel-list');
        }
        channelList = list;
      }
      // After an error nothing was looked at but the shop.
      if (kind !== 'error') offer(frame.pixels, frame.capturedAt, seen);
    },
    onPlace(next) {
      if (next.map && next.map.rawName !== keptMap) {
        moments.push(next.map.mapId === null ? 'map-unknown' : 'map');
      }
      keptMap = next.map?.rawName ?? keptMap;
    },
    lost() {
      beforeFade = null;
      fading = false;
      settleAt = null;
    },
  };
}
