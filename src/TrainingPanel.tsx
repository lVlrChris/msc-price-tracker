import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type { MainView, MinimapSize, PastTraining } from '../shared/types';
import {
  formatClockTime,
  formatDuration,
  formatDurationWords,
  formatExp,
  formatExpShort,
} from './format';
import type { Game } from './game';
import { AttachIcon, StopIcon, WarningIcon } from './icons';
import { minimapFix } from './location';
import { niceTicks } from './scale';
import { ScanWhere } from './ScanPanel';
import { BusyBar, SkeletonText } from './Skeleton';
import {
  AWAY_GRACE_MS,
  msToLevel,
  neededExp,
  ratePerHour,
  rateSeries,
  type MapSession,
  type Training,
} from './training';
import type { LogEntry, Phase, Problem } from './training-run';
import { useWidth } from './use-width';

// The rate "now": EXP over the last five minutes, an hour. Long enough to smooth over a respawn
// wait, short enough to show a change of spot within minutes.
const RATE_WINDOW_MS = 5 * 60_000;
// The graph's points: one every 30 seconds.
const GRAPH_STEP_MS = 30_000;
// Sessions shorter than this don't count in "Before here": a few minutes' rate swings too much.
const PAST_MIN_MS = 5 * 60_000;
// After a fade or the start, how long before the panel warns about a missing map.
const SETTLE_MS = 3000;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The game panel's training view (src/GamePanel.tsx shows it outside the market). Training itself
// runs for as long as the panel is open (src/training-run.ts); this shows what it says.
export function TrainingPanel({ game }: { game: Game }) {
  const run = game.training;
  const { phase, problem, training, fadedAt, minimapSize, log, startedAt } = useSyncExternalStore(
    run.subscribe,
    run.state,
  );
  const [ending, setEnding] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [shownAt] = useState(() => Date.now());
  const [docked, setDocked] = useState(false);
  const [past, setPast] = useState<PastTraining[] | null>(null);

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
  useEffect(() => {
    setPast(null);
    if (!map) return;
    let current = true;
    window.shellApi
      .listTrainingInMap(map.mapId, map.rawName)
      .then((sessions) => {
        if (current) setPast(sessions);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
    // The map's identity, not the object: a new reading of the same map is the same map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapKey]);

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
      startedAt={startedAt}
      settleFrom={Math.max(shownAt, fadedAt ?? 0)}
      minimapSize={minimapSize}
      past={past}
      log={log}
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
  startedAt: number; // when the panel's training run started, for the header's clock
  settleFrom: number; // when the view was shown or the screen last faded: a map can't be known yet
  minimapSize: MinimapSize | null;
  past: PastTraining[] | null;
  log: LogEntry[];
  docked: boolean;
  onToggleDocked: () => void;
  onClose: (next: MainView) => void;
};

// What the panel shows, from its state alone: no loop, no main process. Exported so a page of
// sample data can draw it.
export function TrainingView({
  phase,
  problem,
  training,
  now,
  startedAt,
  settleFrom,
  minimapSize,
  past,
  log,
  docked,
  onToggleDocked,
  onClose,
}: TrainingViewProps) {
  const live = phase === 'training' && problem === null;
  const status =
    phase === 'starting'
      ? problem === 'window-lost'
        ? 'Waiting for the game'
        : 'Starting…'
      : phase === 'ending'
        ? 'Ending…'
        : phase === 'stopped'
          ? 'Stopped'
          : problem === 'frozen'
            ? 'Paused'
            : problem === 'window-lost'
              ? 'Waiting for the game'
              : problem === 'no-bar'
                ? 'No EXP bar'
                : 'Training';

  const { current, away } = training;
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

  return (
    <div className="scan-panel training-panel">
      <header className="scan-head">
        <span className={live ? 'live-dot' : 'live-dot idle'} aria-hidden="true" />
        <strong className="scan-status">{status}</strong>
        <span className="num muted-text">{formatDuration(now - startedAt)}</span>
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

      <ScanWhere missing={missing} known={null} cue={null}>
        <p className={current.map ? 'scan-place' : 'scan-place settling'}>
          {current.map?.name ?? 'Map not read yet'}
        </p>
        {away ? (
          <p className="scan-totals num" title="Back in time, and this session goes on">
            In {away.next.map?.name ?? 'another map'} · back within{' '}
            {formatDuration(Math.max(0, away.since + AWAY_GRACE_MS - now))} to keep this session
          </p>
        ) : (
          <p className="scan-totals num">
            {formatDuration(now - current.startedAt)} in this map · since{' '}
            {formatClockTime(current.startedAt)}
          </p>
        )}
      </ScanWhere>

      <div className="training-body">
        <SessionFigures session={current} now={now} />
        <RateChart session={current} now={now} />
        <BeforeHere past={past} session={current} now={now} />
        <EarlierThisRun sessions={training.earlier} />
      </div>

      <footer className="scan-foot">
        <TrainingNote problem={problem} onClose={onClose} />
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

// The answer: EXP an hour over the last five minutes, and what it adds up to in this map.
// Every line is always there, with a dash until it's known, so nothing moves as data arrives.
function SessionFigures({ session, now }: { session: MapSession; now: number }) {
  const progress = session.progress;
  const rate = progress ? ratePerHour(progress, now, RATE_WINDOW_MS) : null;
  const spent = now - session.startedAt;
  const average = progress && spent >= 60_000 ? (progress.gained * 3_600_000) / spent : null;
  const toLevel = progress ? msToLevel(progress, rate) : null;
  const dash = <span className="muted-text">—</span>;

  return (
    <section className="training-figures" aria-label="This map">
      <div className="training-rate">
        <span className="training-label">EXP an hour</span>
        <span className="training-rate-value num">{rate === null ? dash : formatExp(rate)}</span>
        <span className="training-sub num">
          {rate === null ? (
            progress ? (
              'after the first minute'
            ) : (
              'waiting for the EXP bar'
            )
          ) : (
            <>
              <strong>{formatExp(rate / 60)}</strong> a minute · last 5 min
            </>
          )}
        </span>
      </div>
      <dl className="training-facts num">
        <div>
          <dt>Gained here</dt>
          <dd>{progress ? formatExp(progress.gained) : dash}</dd>
        </div>
        <div>
          <dt>Average here</dt>
          <dd>{average === null ? dash : `${formatExpShort(average)}/h`}</dd>
        </div>
        <div>
          <dt>Level</dt>
          <dd
            title={
              progress ? `This level needs about ${formatExp(neededExp(progress))}` : undefined
            }
          >
            {progress ? `${progress.last.percent.toFixed(2)}%` : dash}
          </dd>
        </div>
        <div>
          <dt>Next level</dt>
          <dd>{toLevel === null ? dash : `in ${formatDurationWords(toLevel)}`}</dd>
        </div>
      </dl>
      <p className="training-events">
        {progress && (progress.levels > 0 || progress.deaths > 0)
          ? [
              progress.levels > 0
                ? `${progress.levels} ${progress.levels === 1 ? 'level' : 'levels'} up`
                : null,
              progress.deaths > 0
                ? `${progress.deaths} ${progress.deaths === 1 ? 'death' : 'deaths'}, ${formatExp(progress.lost)} EXP lost`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')
          : ' '}
      </p>
    </section>
  );
}

const CHART = { height: 132, top: 10, bottom: 22, left: 44, right: 8 };

// EXP an hour over this map's session, each point the five minutes before it. One series, so no
// legend: the heading names it. The session's average is a dashed reference line.
function RateChart({ session, now }: { session: MapSession; now: number }) {
  const [plotRef, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const progress = session.progress;
  // Recomputed every few seconds at most: the series moves with the clock.
  const minute = Math.floor(now / 5000);
  const series = useMemo(
    () => (progress ? rateSeries(progress, now, RATE_WINDOW_MS, GRAPH_STEP_MS) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [progress, minute],
  );
  const spent = now - session.startedAt;
  const average = progress && spent >= 60_000 ? (progress.gained * 3_600_000) / spent : null;

  const plotWidth = Math.max(0, width - CHART.left - CHART.right);
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const from = session.startedAt;
  const to = Math.max(now, from + 10 * 60_000); // at least ten minutes wide, so a start isn't squashed
  const high = Math.max(...series.map((p) => p.rate), average ?? 0);
  // With nothing to scale yet, only the baseline: made-up gridlines would look like data.
  const ticks = high > 0 ? niceTicks(0, high, 3) : [0];
  const top = ticks[ticks.length - 1] || 1;
  const x = (at: number) => CHART.left + ((at - from) / (to - from)) * plotWidth;
  const y = (rate: number) => CHART.top + plotHeight - (rate / top) * plotHeight;
  const path = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.at).toFixed(1)},${y(p.rate).toFixed(1)}`)
    .join('');
  const minutes = (to - from) / 60_000;
  const step = minutes <= 20 ? 5 : minutes <= 60 ? 15 : minutes <= 180 ? 30 : 60;
  const timeTicks: number[] = [];
  for (let m = 0; m <= minutes; m += step) timeTicks.push(m);

  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    if (series.length === 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = from + ((event.clientX - box.left - CHART.left) / plotWidth) * (to - from);
    let best = 0;
    for (let i = 1; i < series.length; i++) {
      if (Math.abs(series[i].at - at) < Math.abs(series[best].at - at)) best = i;
    }
    setActive(best);
  };
  const point = active === null ? null : series[active];

  return (
    <section className="training-chart" aria-label="EXP an hour in this map">
      <h2 className="training-heading">
        EXP an hour in this map
        {average !== null ? (
          <span className="training-key">
            <svg width="18" height="6" aria-hidden="true">
              <line x1="0" y1="3" x2="18" y2="3" className="rate-average" />
            </svg>
            average
          </span>
        ) : null}
      </h2>
      <div className="training-plot" ref={plotRef}>
        {width > 0 ? (
          <svg
            width={width}
            height={CHART.height}
            role="img"
            aria-label={
              series.length > 0
                ? `EXP an hour, last five minutes at each point: now ${formatExp(series[series.length - 1].rate)}`
                : 'No rate yet: it starts after the first minute'
            }
            onPointerMove={onPointer}
            onPointerLeave={() => setActive(null)}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={CHART.left}
                  x2={width - CHART.right}
                  y1={y(t)}
                  y2={y(t)}
                  className="rate-grid"
                />
                <text
                  x={CHART.left - 6}
                  y={y(t)}
                  className="rate-axis"
                  textAnchor="end"
                  dominantBaseline="middle"
                >
                  {formatExpShort(t)}
                </text>
              </g>
            ))}
            {timeTicks.map((m) => (
              <text
                key={m}
                x={x(from + m * 60_000)}
                y={CHART.height - 6}
                className="rate-axis"
                textAnchor={
                  m === 0 ? 'start' : x(from + m * 60_000) > width - 24 ? 'end' : 'middle'
                }
              >
                {m === 0 ? formatClockTime(from) : `${m}m`}
              </text>
            ))}
            {average !== null ? (
              <line
                x1={CHART.left}
                x2={x(now)}
                y1={y(average)}
                y2={y(average)}
                className="rate-average"
              />
            ) : null}
            {path ? <path d={path} className="rate-line" /> : null}
            {series.length > 0 ? (
              <circle
                cx={x(series[series.length - 1].at)}
                cy={y(series[series.length - 1].rate)}
                r={3}
                className="rate-dot"
              />
            ) : null}
            {point ? (
              <g>
                <line
                  x1={x(point.at)}
                  x2={x(point.at)}
                  y1={CHART.top}
                  y2={CHART.top + plotHeight}
                  className="rate-crosshair"
                />
                <circle cx={x(point.at)} cy={y(point.rate)} r={4} className="rate-dot" />
              </g>
            ) : null}
            {series.length === 0 ? (
              <text
                x={CHART.left + plotWidth / 2}
                y={CHART.top + plotHeight / 2}
                className="rate-empty"
                textAnchor="middle"
                dominantBaseline="middle"
              >
                The line starts after the first minute
              </text>
            ) : null}
          </svg>
        ) : null}
        {point ? (
          <div
            className="rate-tooltip num"
            style={{ left: Math.min(Math.max(x(point.at), 70), width - 70) }}
            aria-hidden="true"
          >
            <strong>{formatExp(point.rate)}</strong> an hour
            <span>
              {formatClockTime(point.at)} · {formatDuration(point.at - from)} in
            </span>
          </div>
        ) : null}
      </div>
      <table className="sr-only">
        <caption>EXP an hour in this map, over the five minutes before each time</caption>
        <thead>
          <tr>
            <th>Time</th>
            <th>EXP an hour</th>
          </tr>
        </thead>
        <tbody>
          {series.map((p) => (
            <tr key={p.at}>
              <td>{formatClockTime(p.at)}</td>
              <td>{formatExp(p.rate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function sessionRate(gained: number, ms: number): number {
  return ms > 0 ? (gained * 3_600_000) / ms : 0;
}

// Your earlier sessions in this map, to say whether this one is going well.
function BeforeHere({
  past,
  session,
  now,
}: {
  past: PastTraining[] | null;
  session: MapSession;
  now: number;
}) {
  const counted = (past ?? []).filter(
    (p) =>
      p.endedAt.getTime() - p.startedAt.getTime() >= PAST_MIN_MS &&
      p.startedAt.getTime() < session.startedAt,
  );
  let text: ReactNode;
  if (!session.map) text = 'Your earlier sessions here show once the map is read.';
  else if (past === null) text = <SkeletonText width="16rem" label="Loading your sessions here" />;
  else if (counted.length === 0) text = 'Your first session here (of at least 5 minutes).';
  else {
    const rates = counted.map((p) =>
      sessionRate(p.expGained, p.endedAt.getTime() - p.startedAt.getTime()),
    );
    const best = Math.max(...rates);
    const last = counted[0];
    const spent = now - session.startedAt;
    const gained = session.progress?.gained ?? 0;
    text = (
      <>
        Before here: best <strong>{formatExpShort(best)}/h</strong> · last{' '}
        <strong>{formatExpShort(rates[0])}/h</strong> for{' '}
        {formatDurationWords(last.endedAt.getTime() - last.startedAt.getTime())}
        {spent >= PAST_MIN_MS && gained > 0 ? (
          <span className="muted-text"> · now {formatExpShort(sessionRate(gained, spent))}/h</span>
        ) : null}
      </>
    );
  }
  return <p className="training-before">{text}</p>;
}

// The maps trained in earlier in this run, the latest first.
function EarlierThisRun({ sessions }: { sessions: MapSession[] }) {
  return (
    <section className="training-earlier" aria-label="Earlier this run">
      <h2 className="training-heading">Earlier this run</h2>
      {sessions.length === 0 ? (
        <p className="muted-text training-none">Each map you train in gets its own line here.</p>
      ) : (
        <ol>
          {sessions.map((s) => {
            const end = s.progress?.last.at ?? s.startedAt;
            const ms = Math.max(end - s.startedAt, 1);
            const gained = s.progress?.gained ?? 0;
            return (
              <li key={s.startedAt}>
                <span className="earlier-map">{s.map?.name ?? 'Map not read'}</span>
                <span className="num muted-text">{formatDurationWords(ms)}</span>
                <span className="num">{formatExpShort(gained)}</span>
                <span className="num earlier-rate">
                  {formatExpShort(sessionRate(gained, ms))}/h
                </span>
              </li>
            );
          })}
        </ol>
      )}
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
