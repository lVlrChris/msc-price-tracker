import { useEffect, useState, useSyncExternalStore } from 'react';
import type { MainView, MinimapSize, PastTraining } from '../../shared/types';
import {
  formatDuration,
  formatDurationWords,
  formatClockTime,
  formatExp,
  formatExpShort,
  formatMesos,
} from '../ui/format';
import type { Game } from '../game/game';
import { AttachIcon, StopIcon, WarningIcon } from '../ui/icons';
import { minimapFix } from '../game/location';
import { ScanWhere } from '../scan/ScanPanel';
import { MesoGlyph } from '../ui/MesoGlyph';
import { BusyBar } from '../ui/Skeleton';
import { LevelBar } from './LevelBar';
import { LootList } from './LootList';
import {
  lootPrice,
  lootRows,
  netGain,
  totalWorth,
  usedPrice,
  type LootPrices,
  type LootRow,
} from './loot-worth';
import { RateChart, RATE_WINDOW_MS } from './RateChart';
import {
  averageHere,
  AWAY_GRACE_MS,
  ratePerHour,
  type MapSession,
  type Training,
} from './training';
import type { LogEntry, Phase, Problem } from './training-run';
import { useSyncedData } from '../use-synced-data';
import { useLootPrices } from './use-loot-prices';
import { UsedLine } from './UsedLine';

// After a fade or the start, how long before the panel warns about a missing map.
const SETTLE_MS = 3000;
const NO_PRICES: LootPrices = new Map();

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The game panel's training view (src/game/GamePanel.tsx shows it outside the market). Training itself
// runs for as long as the panel is open (src/training/training-run.ts); this shows what it says.
export function TrainingPanel({ game }: { game: Game }) {
  const run = game.training;
  const { phase, problem, training, fadedAt, minimapSize, log, unsaved } = useSyncExternalStore(
    run.subscribe,
    run.state,
  );
  const prices = useLootPrices(training.current.loot?.items, lootPrice, (err) =>
    run.note(`Couldn't load the loot's prices: ${errorText(err)}`, 'warn'),
  );
  const usedPrices = useLootPrices(training.current.used, usedPrice, (err) =>
    run.note(`Couldn't load what you used costs: ${errorText(err)}`, 'warn'),
  );
  const [ending, setEnding] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [shownAt] = useState(() => Date.now());
  const [docked, setDocked] = useState(false);
  const [pastIn, setPastIn] = useState<{ map: string; sessions: PastTraining[] } | null>(null);

  useEffect(() => {
    document.title = 'Training · MapleStory Price Tracker';
  }, []);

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
      run.note(`Couldn't attach the panel: ${errorText(err)}`, 'error');
    });
  };

  // The clocks and the rate move on even while nothing is gained.
  useEffect(() => {
    if (phase !== 'training') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  // Earlier sessions in the map you're in, once it's known.
  const map = training.current.map;
  const mapKey = map ? `${map.mapId}:${map.rawName}` : null;
  const past = pastIn?.map === mapKey ? pastIn.sessions : null;
  // Bumped when sessions arrive from another device, so the list loads again.
  const [arrivals, setArrivals] = useState(0);
  useSyncedData(['training'], () => setArrivals((n) => n + 1));
  useEffect(() => {
    if (!map || !mapKey) return;
    let current = true;
    window.shellApi
      .listTrainingInMap(map.mapId, map.rawName)
      .then((sessions) => {
        if (current) setPastIn({ map: mapKey, sessions });
      })
      .catch(() => {});
    return () => {
      current = false;
    };
    // The map's identity, not the object: a new reading of the same map is the same map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapKey, arrivals]);

  // Stops training after its current look (saving the session), then closes the panel.
  const close = async (next: MainView) => {
    setEnding(true);
    await game.end();
    await window.shellApi.closeScanPanel(next);
  };

  return (
    <TrainingView
      phase={ending ? 'ending' : phase}
      problem={problem}
      training={training}
      now={now}
      settleFrom={Math.max(shownAt, fadedAt ?? 0)}
      minimapSize={minimapSize}
      past={past}
      prices={prices}
      usedPrices={usedPrices}
      log={log}
      unsaved={unsaved}
      docked={docked}
      onToggleDocked={toggleDocked}
      onClose={close}
    />
  );
}

type TrainingViewProps = {
  phase: Phase;
  problem: Problem | null;
  training: Training;
  now: number;
  settleFrom: number; // when the view was shown or the screen last faded: a map can't be known yet
  minimapSize: MinimapSize | null;
  past: PastTraining[] | null; // in this map; null while they load
  prices: LootPrices | null; // null while they load
  usedPrices: LootPrices | null; // of what was used up; null while they load
  log: LogEntry[];
  unsaved: boolean;
  docked: boolean;
  onToggleDocked: () => void;
  onClose: (next: MainView) => void;
};

// What the panel shows, from its state alone: no loop, no main process. Exported so a page of
// sample data can draw it. Only the loot scrolls: the figures stay where a glance from the game
// finds them, and every one has its place from the start, with a dash until it's known.
export function TrainingView({
  phase,
  problem,
  training,
  now,
  settleFrom,
  minimapSize,
  past,
  prices,
  usedPrices,
  log,
  unsaved,
  docked,
  onToggleDocked,
  onClose,
}: TrainingViewProps) {
  const { current } = training;
  const settling = now - settleFrom < SETTLE_MS;
  const gameAway = problem === 'frozen' || problem === 'window-lost';
  // No map yet, or none read since the screen faded: you may be somewhere else by now.
  const unread =
    current.map === null
      ? 'Sessions are saved without a map'
      : training.fadedAt !== null
        ? "Can't see which map you're in"
        : null;
  const missing =
    phase === 'training' && !settling && !gameAway && unread
      ? { problem: unread, fix: minimapFix(minimapSize) }
      : null;

  const { progress, loot, used } = current;
  const rate = progress && ratePerHour(progress, now, RATE_WINDOW_MS);
  const average = past && averageHere(past, current.startedAt);
  const rows = lootRows(loot?.items ?? [], prices ?? NO_PRICES);
  const usedRows = used && lootRows(used, usedPrices ?? NO_PRICES);

  return (
    <div className="scan-panel training-panel">
      <header className="scan-head">
        <span
          className={phase === 'training' && problem === null ? 'live-dot' : 'live-dot idle'}
          aria-hidden="true"
        />
        <ScanWhere missing={missing} known={null} cue={null}>
          <MapTitle phase={phase} problem={problem} training={training} now={now} />
        </ScanWhere>
        <button
          className="icon-button dock-toggle"
          aria-pressed={docked}
          aria-label="Attach to the game window"
          title={
            docked
              ? 'Attached to the side of the game window. Drag the panel to detach it.'
              : 'Attach to the side of the game window'
          }
          onClick={onToggleDocked}
        >
          <AttachIcon />
        </button>
        <button className="end" onClick={() => onClose('scan-ended')} disabled={phase === 'ending'}>
          <StopIcon size={14} /> End
        </button>
        {phase === 'starting' && problem !== 'window-lost' ? (
          <BusyBar label="Starting training" />
        ) : null}
      </header>

      <section className="training-rate" aria-label="EXP an hour">
        <RateChart
          of="EXP"
          gains={progress}
          height={64}
          startedAt={current.startedAt}
          now={now}
          note={average ? `your average here ${formatExpShort(average.rate)}` : null}
        />
        <p>
          <span>EXP an hour</span>
          <span className="num">
            {!progress ? (
              'waiting for the EXP bar'
            ) : rate === null ? (
              'after the first minute'
            ) : past === null || !current.map ? null : average ? (
              <Compared rate={rate} average={average.rate} />
            ) : (
              'your first session here'
            )}
          </span>
        </p>
        <strong className="training-figure num">
          {rate === null ? <Dash /> : formatExp(rate)}
        </strong>
      </section>

      <LevelBar training={training} rate={rate} now={now} />
      <Totals
        session={current}
        rows={rows}
        usedRows={usedRows ?? []}
        priced={prices !== null && usedPrices !== null}
        now={now}
      />
      <UsedLine key={current.startedAt} rows={usedRows} priced={usedPrices !== null} />

      <div className="training-scroll">
        {rows.length > 0 ? (
          <LootList key={current.startedAt} rows={rows} prices={prices} />
        ) : (
          <p className="training-none">
            {loot
              ? 'No items picked up here yet.'
              : 'What you pick up shows here, read from the messages at the bottom right of the game.'}
          </p>
        )}
        {training.earlier.length > 0 ? <EarlierThisRun sessions={training.earlier} /> : null}
      </div>

      <footer className="scan-foot">
        <TrainingNote problem={problem} onClose={onClose} />
        {unsaved ? (
          <div className="scan-note warn" role="status">
            <WarningIcon size={18} />
            <p>
              <strong>Not saved.</strong> Trying again every 10 seconds.
            </p>
          </div>
        ) : null}
        <ul className="scan-log" aria-live="polite">
          {log.map((entry) => (
            <li key={entry.id} className={entry.tone}>
              <time>{formatClockTime(entry.at.getTime())}</time>
              {entry.text}
            </li>
          ))}
        </ul>
      </footer>
    </div>
  );
}

const Dash = () => <span className="muted-text">—</span>;

// The map you train in, and under it what's going on: how long you've been there, or how long you
// have to come back.
function MapTitle({
  phase,
  problem,
  training: { current, away },
  now,
}: Pick<TrainingViewProps, 'phase' | 'problem' | 'training' | 'now'>) {
  const state =
    problem === 'window-lost'
      ? 'Waiting for the game'
      : phase === 'starting'
        ? 'Starting…'
        : phase === 'ending'
          ? 'Ending…'
          : phase === 'stopped'
            ? 'Stopped'
            : problem === 'frozen'
              ? 'Paused'
              : problem === 'no-bar'
                ? 'No EXP bar'
                : null;
  const here = `${formatDurationWords(now - current.startedAt)} here`;
  return (
    <>
      <p className={current.map ? 'training-map' : 'training-map muted-text'}>
        {current.map?.name ?? (phase === 'starting' ? 'Training' : 'Map not read yet')}
      </p>
      <p className="training-since num">
        {state ? (
          <span>{phase === 'training' ? `${state} · ${here}` : state}</span>
        ) : away ? (
          <>
            <span className="training-trip">In {away.next.map?.name ?? 'another map'}</span>
            <span>
              &nbsp;· back within {formatDuration(Math.max(0, away.since + AWAY_GRACE_MS - now))} to
              keep this session
            </span>
          </>
        ) : (
          <span>{here}</span>
        )}
      </p>
    </>
  );
}

// This pace against your earlier sessions in the map.
function Compared({ rate, average }: { rate: number; average: number }) {
  const off = average > 0 ? Math.round((rate / average - 1) * 100) : 0;
  if (off === 0) return 'same as your average here';
  return (
    <>
      <strong>
        {off > 0 ? '+' : '−'}
        {formatExp(Math.abs(off))}%
      </strong>{' '}
      on your average here
    </>
  );
}

// What you have from this map: the mesos picked up, which are certain, and about what you're left
// with once the loot is sold and what you used is paid for.
function Totals({
  session,
  rows,
  usedRows,
  priced,
  now,
}: {
  session: MapSession;
  rows: LootRow[];
  usedRows: LootRow[];
  priced: boolean;
  now: number;
}) {
  const { loot, startedAt } = session;
  const rate = loot && ratePerHour(loot, now, RATE_WINDOW_MS);
  const net = priced ? netGain(session, rows, usedRows) : null;
  const worth = priced ? totalWorth(rows) : null;
  return (
    <div className="training-totals num">
      <section className="training-mesos" aria-label="Mesos">
        <RateChart of="Mesos" gains={loot} height={52} startedAt={startedAt} now={now} />
        <p>Mesos</p>
        <strong className="training-total">
          {loot ? (
            <>
              <MesoGlyph mesos={loot.mesos} size={26} />
              {formatMesos(loot.mesos)}
            </>
          ) : (
            <Dash />
          )}
        </strong>
        <p>
          {!loot
            ? 'waiting for the first message'
            : rate === null
              ? 'an hour: after the first minute'
              : `${formatMesos(Math.round(rate))} an hour`}
        </p>
      </section>
      <section aria-label="Net gain" title="Mesos and loot, less what you used, at today’s prices">
        <p>Net gain, about</p>
        <strong className="training-total">
          {net === null ? <Dash /> : `${net < 0 ? '−' : ''}${formatMesos(Math.abs(net))}`}
        </strong>
        <p>
          {rows.length === 0
            ? 'no loot yet'
            : worth === null
              ? 'no price for the loot'
              : `with ${formatMesos(worth)} in loot`}
        </p>
      </section>
    </div>
  );
}

// The maps trained in earlier in this run, the latest first.
function EarlierThisRun({ sessions }: { sessions: MapSession[] }) {
  return (
    <section className="training-earlier" aria-label="Earlier this run">
      <h2>Earlier this run</h2>
      <ol className="num">
        {sessions.map((s) => {
          const end = s.progress?.last.at ?? s.startedAt;
          const ms = Math.max(end - s.startedAt, 1);
          const gained = s.progress?.gained ?? 0;
          return (
            <li key={s.startedAt}>
              <strong className="earlier-map" title={s.map?.name}>
                {s.map?.name ?? 'Map not read'}
              </strong>
              <span>{formatDurationWords(ms)}</span>
              <span>{formatExpShort(gained)} EXP</span>
              <strong>{formatExpShort((gained * 3_600_000) / ms)}/h</strong>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function TrainingNote({
  problem,
  onClose,
}: {
  problem: Problem | null;
  onClose: (next: MainView) => void;
}) {
  if (problem === null) return null;
  const [title, body] =
    problem === 'frozen'
      ? ["Paused: the game isn't updating.", 'Was it minimised? Training goes on when it’s back.']
      : problem === 'no-bar'
        ? ["Can't see the EXP bar.", 'Is the status bar at the bottom of the game showing?']
        : problem === 'window-lost'
          ? ["Can't find the MapleStory window.", 'Still looking; if it was renamed or closed,']
          : ["Couldn't read the game.", problem.error];
  return (
    <div className="scan-note warn">
      <WarningIcon size={18} />
      <p>
        <strong>{title}</strong> {body}
        {problem === 'window-lost' ? (
          <>
            {' '}
            <button className="link" onClick={() => onClose('setup-window')}>
              pick the window again
            </button>
            .
          </>
        ) : null}
      </p>
    </div>
  );
}
