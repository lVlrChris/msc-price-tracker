import { useMemo, useState, type PointerEvent } from 'react';
import { formatClockTime, formatDuration, formatExp } from '../ui/format';
import { useWidth } from '../ui/use-width';
import { rateSeries, type GainPoint } from './training';

// The rate "now": what came in over the last five minutes, an hour. Long enough to smooth over a
// respawn wait, short enough to show a change of spot within minutes.
export const RATE_WINDOW_MS = 5 * 60_000;
// The graph's points: one every 30 seconds.
const GRAPH_STEP_MS = 30_000;
// How far back the graphs go, at most: longer, and what's happening now is squashed into a corner
// (the user's pick, 2026-12-16). The figures still cover the whole session.
const GRAPH_SPAN_MS = 2 * 3_600_000;
// Half the widest tooltip: how close its middle may come to the window's edges.
const TOOLTIP_REACH = 125;

type Props = {
  of: 'EXP' | 'Mesos';
  gains: { points: GainPoint[] } | null;
  height: number;
  startedAt: number; // the session's
  now: number;
  /** A last word for the hover readout: your average here. */
  note?: string | null;
};

// EXP or mesos an hour over this map's session, the last two hours of it at most, each point the
// five minutes before it. It lies behind the words it explains and takes no room of its own, so
// it's kept to its shape: a line and a faint fill, from zero, as wide as its box from the start. The
// figure and the time of each point show on hover, in a readout under it.
export function RateChart({ of, gains, height, startedAt, now, note = null }: Props) {
  const [boxRef, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  // Recomputed every few seconds at most: the series moves with the clock.
  const tick = Math.floor(now / 5000);
  const series = useMemo(
    () => (gains ? rateSeries(gains, now, RATE_WINDOW_MS, GRAPH_STEP_MS, now - GRAPH_SPAN_MS) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gains, tick],
  );

  const from = series[0]?.at ?? now;
  const to = series.at(-1)?.at ?? now;
  const high = Math.max(0, ...series.map((p) => p.rate));
  // The line's highest point keeps its whole width in view.
  const plot = height - 3;
  const x = (at: number) => ((at - from) / Math.max(to - from, 1)) * width;
  const y = (rate: number) => height - (high > 0 ? (rate / high) * plot : 0);
  const path = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.at).toFixed(1)},${y(p.rate).toFixed(1)}`)
    .join('');

  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    if (series.length < 2) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = from + ((event.clientX - box.left) / width) * (to - from);
    let best = 0;
    for (let i = 1; i < series.length; i++) {
      if (Math.abs(series[i].at - at) < Math.abs(series[best].at - at)) best = i;
    }
    setActive(best);
  };
  const point = active === null ? undefined : series[active];
  // The mesos graph is half as wide as the window, at its left: its readout may stick out.
  const room = of === 'EXP' ? width : width * 2;

  return (
    <div className="rate-backdrop" ref={boxRef}>
      {width > 0 ? (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={
            series.length > 0
              ? `${of} an hour in this map, since ${formatClockTime(from)}: now ${formatExp(series[series.length - 1].rate)}`
              : 'No rate yet: it starts after the first minute'
          }
          onPointerMove={onPointer}
          onPointerLeave={() => setActive(null)}
        >
          <rect width={width} height={height} className="rate-reach" />
          {series.length > 1 ? (
            <g className="rate-shape">
              <path d={`${path}L${width},${height}L0,${height}Z`} className="rate-fill" />
              <path d={path} className="rate-line" />
            </g>
          ) : null}
          {point ? (
            <g>
              <line x1={x(point.at)} x2={x(point.at)} y2={height} className="rate-crosshair" />
              <circle cx={x(point.at)} cy={y(point.rate)} r={4} className="rate-dot" />
            </g>
          ) : null}
        </svg>
      ) : null}
      {point ? (
        <div
          className="rate-tooltip num"
          style={{ left: Math.min(Math.max(x(point.at), TOOLTIP_REACH), room - TOOLTIP_REACH) }}
          aria-hidden="true"
        >
          <strong>{formatExp(point.rate)}</strong> {of === 'EXP' ? of : 'mesos'} an hour
          <span>
            {formatClockTime(point.at)} · {formatDuration(point.at - startedAt)} in
            {note ? ` · ${note}` : ''}
          </span>
        </div>
      ) : null}
      {/* On a div: a table grows to its rows whatever its height, so it can't clip itself. */}
      <div className="sr-only">
        <table>
          <caption>{of} an hour in this map, over the five minutes before each time</caption>
          <thead>
            <tr>
              <th>Time</th>
              <th>{of} an hour</th>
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
      </div>
    </div>
  );
}
