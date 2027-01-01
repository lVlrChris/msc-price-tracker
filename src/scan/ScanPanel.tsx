import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import type {
  ItemRef,
  MainView,
  MinimapSize,
  SavedShop,
  ScannedShop,
  ScanSession,
  SettledRow,
  ShopRow,
  WatchedItem,
  WatchMatch,
} from '../../shared/types';
import type { ShopStock } from '../../shared/own-shop';
import type { Game } from '../game/game';
import { formatMesos, formatMesosShort, formatPlace, roundMesos } from '../ui/format';
import { AttachIcon, BellIcon, CoveredIcon, StopIcon, WarningIcon } from '../ui/icons';
import { ItemIcon } from '../ui/ItemIcon';
import { NO_PLACE, placeWarning, type Place } from '../game/location';
import { MesoGlyph } from '../ui/MesoGlyph';
import { LOW_CONFIDENCE } from './ocr-confidence';
import { startScan, type Phase } from './scan-run';
import { hoverLine, type HoverState } from '../vision/hover-line';
import { SellingView } from '../inventory/SellingView';
import { errorText, rowIsUnsure, type Problem } from './shop-reader';
import { BusyBar, SkeletonShop } from '../ui/Skeleton';
import { SoldCoin } from '../ui/SoldCoin';
import { pricedBundle } from './stack';
import { belowNpcPrice, typicalPrice, verdict } from '../prices/verdict';
import { VerdictMark } from '../prices/VerdictMark';

const LOG_LENGTH = 4;
// How long a row's mark lasts: a bell swinging or a saved row's wash (App.css, bell-ring and
// row-fresh), plus a margin.
const PULSE_MS = 1000;

// Rows marked for a moment, by slot, and a count that keys the mark, so a second one in the
// same slot plays again. Cleared once it's over: rows are keyed by slot, so a listing that
// scrolls into the slot later would play it too.
type Pulse = { slots: number[]; n: number } | null;

function pulseKey(pulse: Pulse, slot: number): number | null {
  return pulse?.slots.includes(slot) ? pulse.n : null;
}
// After a scan starts or a fade, how long before the panel warns about a missing place: a
// map is read about a second after you arrive, and walking shouldn't flash a warning.
const SETTLE_MS = 3000;

function elapsed(from: Date, now: Date): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function clock(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Problems that mean the shop on screen is no longer what the game shows.
const STALE: Problem['kind'][] = ['no-shop', 'no-match', 'frozen', 'window-lost'];

type Visit = { id: number; title: string; seller: string; newRows: number };

type LogEntry = { id: number; at: Date; text: string; tone?: 'warn' | 'error' };

// The scan panel: its own window beside the game (opened by Scan in the main window).
// It starts scanning as soon as it opens and ends the scan's session when you press End.
// `game`: what the game panel knows across its views (src/game/game.ts). The scan's jobs run on what its
// screen watcher sees (src/scan/scan-run.ts); this draws what they say.
export function ScanPanel({ game }: { game: Game }) {
  const [phase, setPhase] = useState<Phase>('starting');
  const [session, setSession] = useState<ScanSession | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [reading, setReading] = useState<ScannedShop | null>(null);
  const [readingShop, setReadingShop] = useState(false); // a shop just opened, still being read
  const [visit, setVisit] = useState<Visit | null>(null);
  const [totals, setTotals] = useState(game.scan.totals); // carried across the scan's stretches
  useEffect(() => {
    game.scan.totals = totals;
  }, [game, totals]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [place, setPlace] = useState<Place>(NO_PLACE);
  const [minimapSize, setMinimapSize] = useState<MinimapSize | null>(null);
  // Attached to the side of the game window (electron/app/panel-dock.ts). Main keeps the setting.
  const [docked, setDocked] = useState(false);
  // Your own shop is open (docs/selling-plan.md), and the item last hovered in your inventory or
  // storage. It stays after the tooltip goes: you hover, drag it to the shop, then type its price.
  // A tooltip that can't be told leaves it as it was.
  const [selling, setSelling] = useState(false);
  // What it has for sale, as far as it's been scrolled through. Null until it's read.
  const [stock, setStock] = useState<ShopStock | null>(null);
  const [focus, setFocus] = useState<{ itemId: number; name: string } | null>(null);
  // What the scan makes of the tooltip right now, for the line above the focused item. The loop
  // says it on every look at the windows, so an unchanged one keeps the same state.
  const [hover, setHoverState] = useState<HoverState>({ kind: 'no-window' });
  const setHover = (next: HoverState) => {
    if (next.kind === 'item') setFocus({ itemId: next.itemId, name: next.name });
    setHoverState((current) => (hoverLine(current).text === hoverLine(next).text ? current : next));
  };

  // The scan runs outside React and only ever sees the setters of the render it started in.
  // `stopRef` stops it, once the look under way is done.
  const stopRef = useRef<() => Promise<void>>(async () => {});
  const logId = useRef(0);

  const addLog = (text: string, tone?: LogEntry['tone']) =>
    setLog((entries) =>
      [{ id: ++logId.current, at: new Date(), text, tone }, ...entries].slice(0, LOG_LENGTH),
    );

  // Rows marked for a moment (see Pulse): bells swinging, and rows just saved.
  const [ring, setRing] = useState<Pulse>(null);
  const [fresh, setFresh] = useState<Pulse>(null);
  const pulseId = useRef(0);
  const pulse = (setPulse: Dispatch<SetStateAction<Pulse>>, slots: number[]) => {
    const n = ++pulseId.current;
    setPulse({ slots, n });
    setTimeout(() => setPulse((current) => (current?.n === n ? null : current)), PULSE_MS);
  };
  const ringBells = (slots: number[]) => pulse(setRing, slots);
  const markSaved = (slots: number[]) => pulse(setFresh, slots);

  useEffect(() => {
    document.title = 'Scanning · MapleStory Price Tracker';
  }, []);

  // Main switches it off when you drag the panel away.
  useEffect(() => {
    window.shellApi
      .isPanelDocked()
      .then(setDocked)
      .catch(() => {});
    return window.shellApi.onPanelDocked(setDocked);
  }, []);

  const toggleDocked = () => {
    const next = !docked;
    setDocked(next);
    window.shellApi.setPanelDocked(next).catch((err) => {
      setDocked(!next);
      addLog(`Couldn't attach the panel: ${errorText(err)}`, 'error');
    });
  };

  const openInPrices = (item: ItemRef) =>
    window.shellApi
      .openInPrices(item)
      .catch((err) => addLog(`Couldn't open ${item.name}: ${errorText(err)}`, 'error'));

  // The elapsed time in the header.
  useEffect(() => {
    if (phase !== 'scanning') return;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const recordSave = (saved: SavedShop, shop: ScannedShop) => {
    setVisit((v) => ({
      id: saved.visitId,
      title: shop.title,
      seller: shop.seller,
      newRows: (v?.id === saved.visitId ? v.newRows : 0) + saved.savedRows,
    }));
    setTotals((t) => ({
      shops: t.shops + (saved.newVisit ? 1 : 0),
      rows: t.rows + saved.savedRows,
    }));
  };

  // Start on open. The timeout matters in development: StrictMode mounts, unmounts and
  // mounts again right away, and only the second mount's timer survives to start a scan.
  useEffect(() => {
    let stop: (() => Promise<void>) | null = null;
    const timer = setTimeout(() => {
      const started = startScan(
        {
          setProblem,
          setReading,
          setReadingShop,
          setSession,
          setNow,
          setPhase,
          addLog,
          recordSave,
          setPlace,
          ringBells,
          markSaved,
          setStock,
          setSelling,
          setHover,
          setMinimapSize,
        },
        game,
      );
      stop = started;
      stopRef.current = started;
    }, 0);
    return () => {
      clearTimeout(timer);
      void stop?.();
    };
    // `game` stays the same for as long as the panel is up (GamePanel).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stops the scan, then looking at the game, training and the session, then closes the panel;
  // `next` is what the main window shows.
  const close = async (next: MainView) => {
    setPhase('ending');
    await stopRef.current();
    await game.end();
    await window.shellApi.closeScanPanel(next);
  };

  // The save count belongs to the shop on screen only if that shop was saved (an empty
  // or fully covered shop has nothing to save). Matched by seller, like the main process
  // does: the title can read differently from one capture to the next.
  const visitOfReading = visit && reading && visit.seller === reading.seller ? visit : null;
  const stale = problem !== null && STALE.includes(problem.kind);
  const live = phase === 'scanning' && !stale;
  const settling =
    session !== null &&
    now.getTime() - Math.max(session.startedAt.getTime(), place.fadedFrom?.at ?? 0) < SETTLE_MS;
  // With the game paused or gone, that's what needs you, and nothing can be read anyway.
  const gameAway = problem?.kind === 'frozen' || problem?.kind === 'window-lost';
  const missing =
    phase === 'scanning' && !settling && !gameAway ? placeWarning(place, minimapSize) : null;
  const shownRows = reading ? reading.rows.length + reading.coveredSlots.length : 0;
  const status =
    phase === 'starting'
      ? problem?.kind === 'window-lost'
        ? 'Waiting for the game'
        : 'Starting…'
      : phase === 'ending'
        ? 'Ending…'
        : phase === 'stopped'
          ? 'Stopped'
          : problem?.kind === 'frozen'
            ? 'Paused'
            : problem?.kind === 'window-lost'
              ? 'Waiting for the game'
              : problem?.kind === 'no-shop' || problem?.kind === 'no-match'
                ? 'Waiting for a shop'
                : selling
                  ? 'Selling'
                  : 'Scanning';

  return (
    <div className="scan-panel">
      <header className="scan-head">
        <span className={live ? 'live-dot' : 'live-dot idle'} aria-hidden="true" />
        {/* Takes the free width, so a longer status never moves the timer or End. */}
        <strong className="scan-status">{status}</strong>
        {session ? <span className="num muted-text">{elapsed(session.startedAt, now)}</span> : null}
        <button
          className="icon-button dock-toggle"
          aria-pressed={docked}
          aria-label="Attach to the game window"
          title={
            docked
              ? 'Attached to the side of the game window. Drag the panel to detach it.'
              : 'Attach to the side of the game window'
          }
          onClick={toggleDocked}
        >
          <AttachIcon />
        </button>
        <button className="end" onClick={() => close('scan-ended')} disabled={phase === 'ending'}>
          <StopIcon size={14} /> End
        </button>
        {/* Work you're waiting on: starting up (not waiting for a game that isn't there), or
            reading a shop you just opened. */}
        {phase === 'starting' && problem?.kind !== 'window-lost' ? (
          <BusyBar label="Starting the scan" />
        ) : readingShop && phase === 'scanning' ? (
          <BusyBar label="Reading the shop" at="now" />
        ) : null}
      </header>
      <ScanWhere
        missing={missing}
        known={formatPlace(place.map?.name ?? null, place.channel)}
        cue={visit?.id ?? null}
      >
        <PlaceLine place={place} settling={settling} scanning={phase === 'scanning'} />
        <p className="scan-totals num">
          {totals.shops} {totals.shops === 1 ? 'shop' : 'shops'} · {totals.rows}{' '}
          {totals.rows === 1 ? 'row' : 'rows'} saved
        </p>
      </ScanWhere>

      {selling && phase === 'scanning' ? (
        <SellingView focus={focus} hover={hover} stock={stock} onOpen={openInPrices} />
      ) : readingShop && phase === 'scanning' ? (
        <SkeletonShop />
      ) : reading ? (
        <section
          className={stale ? 'scan-shop stale' : 'scan-shop'}
          aria-label={stale ? 'Last shop' : 'Current shop'}
        >
          <div className="shop-head">
            <h1 className="shop-title">{reading.title || 'Untitled shop'}</h1>
            <p className="shop-meta">
              <span>by {reading.seller || 'unknown seller'}</span>
              <span className="num">
                {stale
                  ? 'no longer open'
                  : `${shownRows} ${shownRows === 1 ? 'row' : 'rows'}` +
                    (visitOfReading ? ` · ${visitOfReading.newRows} new` : '')}
              </span>
            </p>
          </div>
          <ShopRows reading={reading} ring={ring} fresh={fresh} onOpen={openInPrices} />
        </section>
      ) : (phase === 'scanning' || phase === 'starting') &&
        (!problem || problem.kind === 'no-shop') ? (
        // From the start too: what to do next is the same while the scan gets going.
        <p className="scan-empty muted-text">Open a player shop and scroll through it.</p>
      ) : null}

      {/* Notes sit at the foot, under the shop, so one coming or going never moves the rows.
          "No shop open" has none: the header already says "Waiting for a shop". */}
      <footer className="scan-foot">
        {problem && problem.kind !== 'no-shop' ? (
          <ProblemNote problem={problem} onClose={close} />
        ) : null}
        <ol className="scan-log" aria-label="Recent events" aria-live="polite">
          {log.map((entry) => (
            <li key={entry.id} className={entry.tone}>
              <time className="num">{clock(entry.at)}</time> {entry.text}
            </li>
          ))}
        </ol>
      </footer>
    </div>
  );
}

// Where you are, as a shop opened now would be saved. Right after a fade that isn't known
// yet, so the last place stays up, out of live colour, until a reading settles it.
function PlaceLine({
  place,
  settling,
  scanning,
}: {
  place: Place;
  settling: boolean;
  scanning: boolean;
}) {
  const before = settling ? place.fadedFrom : null;
  const { map, channel } = before ?? place;
  const known = scanning ? formatPlace(map?.name ?? null, channel) : null;
  if (!known) return <p className="scan-place num settling">Map and channel not read yet</p>;
  return <p className={before ? 'scan-place num settling' : 'scan-place num'}>{known}</p>;
}

type Band = { problem: string; fix: string };

// One fixed-height block, so the shop below never moves: the place and the counts, or, while a
// shop would be saved without its place, a warning band in their space. Both layers stay
// mounted in the same grid cell and a class says which one shows, so the band can fade out as
// well as in (React removing it would cut it off), and a band that goes and comes back
// mid-fade turns around instead of jumping.
export function ScanWhere({
  missing,
  known,
  cue,
  children,
}: {
  missing: { problem: string; fix: string } | null;
  known: string | null;
  /** Changes when the band should flash again: the shop visit being saved. */
  cue: number | null;
  children: ReactNode;
}) {
  // The fix comes before the known half, so the ellipsis cuts the map name, not what to do.
  const band: Band | null = missing
    ? { problem: missing.problem, fix: known ? `${missing.fix} · ${known}` : missing.fix }
    : null;
  // While the band fades out its text must stay what it said, not go blank or read the place
  // that just settled it. So the last band shown is kept, and updated during render when the
  // text changes (React's pattern for state that follows a prop; compared as strings, since
  // `missing` is a new object every render).
  const [last, setLast] = useState<Band | null>(band);
  if (band && (band.problem !== last?.problem || band.fix !== last?.fix)) setLast(band);
  const shown = band ?? last;
  const warning = band !== null;

  return (
    <div className="scan-where">
      <div className={warning ? 'where-place out' : 'where-place'} aria-hidden={warning}>
        {children}
      </div>
      {shown ? <PlaceWarning band={shown} on={warning} cue={cue} /> : null}
    </div>
  );
}

// At the top, where the eye lands from the game: a shop saved now won't say where it was.
// Two lines that each end in an ellipsis on the narrowest panel, the whole text in the title.
// Hidden (after its fade) while "on" is false, so it can't be hovered or read out.
//
// The flash is a layer of its own, keyed by the cue: a new key makes React replace the layer,
// and a keyframe animation runs whenever an element appears, so each shop saved without its
// place flashes the band again without the band itself fading out and in.
function PlaceWarning({ band, on, cue }: { band: Band; on: boolean; cue: number | null }) {
  return (
    <div
      className={on ? 'place-warning on' : 'place-warning'}
      role="status"
      aria-hidden={!on}
      title={`${band.problem}. ${band.fix}`}
    >
      <span className="place-flash" key={cue ?? 'none'} aria-hidden="true" />
      <WarningIcon size={18} />
      <p>
        <strong>{band.problem}</strong>
        <span>{band.fix}</span>
      </p>
    </div>
  );
}

function ProblemNote({
  problem,
  onClose,
}: {
  problem: Problem;
  onClose: (next: MainView) => void;
}) {
  switch (problem.kind) {
    case 'no-shop':
      return null; // the header's "Waiting for a shop" says it
    case 'no-match':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>No shop found for 2 minutes.</strong> Open a shop, or{' '}
            <button className="link" onClick={() => onClose('setup-calibrate')}>
              recalibrate
            </button>
            .
          </p>
        </div>
      );
    case 'frozen':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>Paused: the game isn't updating.</strong> Was it minimised? Scanning goes on
            when it's back.
          </p>
        </div>
      );
    case 'window-lost':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>Can't find the MapleStory window.</strong> Still looking; if it was renamed or
            closed,{' '}
            <button className="link" onClick={() => onClose('setup-window')}>
              pick the window again
            </button>
            .
          </p>
        </div>
      );
    case 'not-calibrated':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>Not calibrated yet.</strong> The tracker needs to see one shop first.{' '}
            <button className="link" onClick={() => onClose('setup-calibrate')}>
              Calibrate
            </button>
          </p>
        </div>
      );
    case 'error':
      return (
        <div className="scan-note error-note">
          <WarningIcon size={18} />
          <p>
            <strong>Something went wrong.</strong> {problem.message}
          </p>
        </div>
      );
  }
}

// A row, read now or remembered from before a tooltip covered it, or a covered row nothing
// is known about.
type Line = { slot: number; row: SettledRow; covered: boolean } | { slot: number; row: null };

// The visible rows in shop order, covered ones included, one line per row like the game, so
// a tooltip moving over the shop never changes how many lines there are.
function shopLines(reading: ScannedShop): Line[] {
  const known = new Set(reading.coveredRows.map(({ row }) => row.slot));
  const lines: Line[] = [
    ...reading.rows.map((row) => ({ slot: row.row.slot, row, covered: false })),
    ...reading.coveredRows.map((row) => ({ slot: row.row.slot, row, covered: true })),
    ...reading.coveredSlots.filter((slot) => !known.has(slot)).map((slot) => ({ slot, row: null })),
  ];
  return lines.sort((a, b) => a.slot - b.slot);
}

type ShopRowsProps = {
  reading: ScannedShop;
  ring: Pulse; // bells swinging now
  fresh: Pulse; // rows just saved
  onOpen: (item: ItemRef) => void;
};

function ShopRows({ reading, ring, fresh, onOpen }: ShopRowsProps) {
  const lines = shopLines(reading);
  if (lines.length === 0) return <p className="scan-empty muted-text">This shop is empty.</p>;

  return (
    <ol className="scan-rows">
      {lines.map((line) => {
        if (line.row)
          return (
            <RowLine
              key={line.slot}
              settled={line.row}
              covered={line.covered}
              ring={pulseKey(ring, line.slot)}
              fresh={pulseKey(fresh, line.slot)}
              onOpen={onOpen}
            />
          );
        return (
          <li key={line.slot} className="scan-row covered">
            <ItemIcon itemId={null} />
            <span className="row-name">
              <span className="name-text">Row {line.slot + 1} is under the tooltip</span>
            </span>
            <span className="row-figure">
              <span className="row-slot">
                <CoveredIcon size={16} />
              </span>
            </span>
            <span className="row-details">
              <span>Move the mouse away to read it.</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// What an NPC pays for one, when this for-sale row's price is below it: buy it, sell it on.
function npcPriceAbove({ row, item, context }: SettledRow): number | null {
  if (row.price === null || row.soldOut || !context) return null;
  const each = row.price / pricedBundle(row.bundle, item.itemId);
  return belowNpcPrice(each, context) ? context.npcPrice : null;
}

// "An NPC pays 20 · 2 more", per item for a stack: "An NPC pays 20 each · 1.5 more each".
// A star stack is one item, so it gets no "each".
function npcLine({ row, item }: SettledRow, npc: number): string {
  const bundle = pricedBundle(row.bundle, item.itemId);
  const each = bundle > 1 ? ' each' : '';
  const more = roundMesos(npc - row.price! / bundle);
  return `An NPC pays ${formatMesos(npc)}${each} · ${formatMesos(more)} more${each}`;
}

// Cheap or pricey: an arrow after the price, down or up, drawn like the other line icons.
// Typical gets nothing, so the panel stays quiet and the arrows stand out. Below what an NPC
// pays wins over both: the arrow through a floor, whatever the other listings say.
function VerdictArrow({ settled }: { settled: SettledRow }) {
  const { row, item, context } = settled;
  if (row.price === null || row.soldOut || !context) return null;
  const npc = npcPriceAbove(settled);
  if (npc !== null) {
    return <VerdictMark verdict="npc" label={`Below what an NPC pays: ${npcLine(settled, npc)}`} />;
  }
  const bundle = pricedBundle(row.bundle, item.itemId);
  const each = row.price / bundle;
  const found = verdict(each, context);
  if (found === null || found === 'typical') return null;
  const usual = typicalPrice(context.unitPrices)!;
  const percent = Math.round(Math.abs(each / usual - 1) * 100);
  const what = found === 'cheap' ? `Cheap: ${percent}% below` : `Pricey: ${percent}% above`;
  const tip = `${what} the usual ${formatMesos(roundMesos(usual))}${bundle > 1 ? ' each' : ''} (${context.asking.count} listings this week)`;
  return <VerdictMark verdict={found} label={tip} />;
}

type RowLineProps = {
  settled: SettledRow;
  covered: boolean; // under a tooltip: this is the row's last reading
  ring: number | null; // its bell is swinging: the swing's key
  fresh: number | null; // just saved: the wash's key
  onOpen: (item: ItemRef) => void;
};

function RowLine({ settled, covered, ring, fresh, onOpen }: RowLineProps) {
  const { row, item, name, nameNote: note, watch } = settled;
  const unsure = rowIsUnsure(settled);
  // More than one item for the price: a star stack is one, so it gets no "638 Ã— 862".
  const stack = pricedBundle(row.bundle, item.itemId) > 1;
  const npc = covered ? null : npcPriceAbove(settled);
  const classes = [
    'scan-row',
    unsure ? 'unsure' : '',
    covered ? 'held' : '',
    row.soldOut ? 'sold' : '',
    watch?.kind === 'below' ? 'at-target' : '',
    npc !== null ? 'below-npc' : '',
    stack && row.price !== null ? 'has-each' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const doubt = unsure ? unsureReason(row) : null;
  const bell = bellLabel(watch);
  // The watch's target, each like the target itself: said in Ink when the row reaches it, and
  // in Muted on a watched row above it, so you see how far off it is without opening Prices.
  const goal =
    watch?.kind === 'below' || watch?.kind === 'seen' ? targetText(watch.watch, row) : null;
  const target = watch?.kind === 'below' ? `At your target (${goal})` : null;
  const aboveTarget = watch?.kind === 'seen' && goal !== null ? `Target ${goal}` : null;
  const maybe = watch?.kind === 'maybe' ? 'Maybe watched: hover it to check' : null;
  const npcSay = npc !== null ? npcLine(settled, npc) : null;
  // In order of what needs you most, since the line is cut off when it runs long.
  const details = [
    target,
    npcSay,
    doubt,
    maybe,
    row.soldOut ? 'sold' : null,
    aboveTarget,
    note,
  ].filter(Boolean);
  return (
    <li className={classes}>
      {/* Its own layer, keyed like the bell, so it plays when it appears and the row itself
          is never replaced (rows are keyed by slot). */}
      {fresh !== null ? <span className="row-fresh" key={fresh} aria-hidden="true" /> : null}
      <ItemIcon itemId={item.itemId} />
      {/* The name is the way to Prices: no button column, so long names keep the width. */}
      <span className="row-name">
        {item.name ? (
          <button
            className="row-name-link"
            title={`Open ${name} in Prices`}
            aria-label={`Open ${name} in Prices${bell ? `, ${bell}` : ''}`}
            onClick={() => onOpen(item)}
          >
            <span className="name-text">
              <NameWithBell name={name} match={watch} ring={ring} />
            </span>
          </button>
        ) : (
          <span className="name-text">
            <NameWithBell name="Unnamed item" match={watch} ring={ring} />
          </span>
        )}
      </span>
      <span className="row-figure">
        {row.price === null ? (
          <span className="muted-text">no price</span>
        ) : (
          <>
            {row.soldOut ? <SoldCoin /> : <MesoGlyph mesos={row.price} size={16} />}
            <span className="price num">{formatMesos(row.price)}</span>
            <span className="sr-only"> mesos{row.soldOut ? ', sold' : ''}</span>
          </>
        )}
        {/* One fixed slot after every price, so the prices line up whatever follows them. */}
        <span className="row-slot">
          {covered ? (
            <span title="Under the tooltip: shown from an earlier reading">
              <CoveredIcon size={16} />
              <span className="sr-only">Under the tooltip: shown from an earlier reading</span>
            </span>
          ) : (
            <VerdictArrow settled={settled} />
          )}
        </span>
        <span className="sr-only">, OCR confidence {Math.round(row.confidence)}</span>
      </span>
      {/* The second line says only what needs saying; a plain good reading has none. It is
          one line, cut off if it runs long, so the tooltip holds all of it. */}
      <span className="row-details" title={details.join(' · ') || undefined}>
        {target ? <span className="row-say">{target}</span> : null}
        {npcSay ? <span className="row-say">{npcSay}</span> : null}
        {doubt ? (
          <span className="row-doubt">
            <WarningIcon size={14} />
            {doubt}
          </span>
        ) : null}
        {maybe ? <span>{maybe}</span> : null}
        {row.soldOut ? <span className="sold-tag">sold</span> : null}
        {aboveTarget ? <span>{aboveTarget}</span> : null}
        {note ? <span>{note}</span> : null}
      </span>
      {stack && row.price !== null ? (
        <span className="row-each num">
          {row.bundle} Ã— {formatMesosShort(roundMesos(row.price / row.bundle!))}
        </span>
      ) : null}
    </li>
  );
}

// A watched row's target as the detail line says it: per item, so "each" on a stack, whose
// column shows the bundle's price. Null when the watch has no target.
function targetText(watch: WatchedItem, row: ShopRow): string | null {
  const { targetPrice, itemId } = watch;
  if (targetPrice === null) return null;
  const price = formatMesos(roundMesos(targetPrice));
  return pricedBundle(row.bundle, itemId) > 1 ? `${price} each` : price;
}

// Why a row is unsure, in the words the second line uses.
function unsureReason(row: ShopRow): string {
  if (row.price === null) return `Couldn't read the price “${row.rawPrice}”`;
  if (row.priceConfidence < LOW_CONFIDENCE)
    return `Price unsure · ${Math.round(row.priceConfidence)}`;
  if (row.byIcon?.kind === 'disputed') return 'Icon is another item: hover it in the game';
  return row.truncated ? 'Name cut off: hover it in the game' : 'Item not recognised';
}

// After a watched item's name: a bell, like the Prices list. Filled in latte for a watched
// item, in ink when it's at or below the target, an outline when the cut-off name only
// might be one.
function bellLabel(match: WatchMatch | undefined): string | null {
  if (!match || match.kind === 'none') return null;
  return { maybe: 'Maybe watched', seen: 'Watched', below: 'At your target' }[match.kind];
}

// The name with the bell glued to its last word, so a wrapped name never leaves the bell
// behind on a line of its own.
function NameWithBell({
  name,
  match,
  ring,
}: {
  name: string;
  match: WatchMatch | undefined;
  ring: number | null;
}) {
  if (!bellLabel(match)) return <>{name}</>;
  const cut = name.lastIndexOf(' ') + 1;
  return (
    <>
      {name.slice(0, cut)}
      <span className="name-tail">
        {name.slice(cut)}
        {/* A new swing is a new bell: the key replaces it, and its animation plays again. */}
        <WatchBell key={ring ?? 'still'} match={match} ringing={ring !== null} />
      </span>
    </>
  );
}

// The bell swings, once, when the alert sound plays for this row (`ringing`), and only for
// a row at its target: that's the one moment the panel needs you.
function WatchBell({ match, ringing }: { match: WatchMatch | undefined; ringing: boolean }) {
  const label = bellLabel(match);
  if (!label) return null;
  const ring = ringing && match!.kind === 'below';
  return (
    <span className={`row-bell ${match!.kind}${ring ? ' ring' : ''}`} title={label}>
      <BellIcon size={14} filled={match!.kind !== 'maybe'} />
      <span className="sr-only">{label}</span>
    </span>
  );
}
