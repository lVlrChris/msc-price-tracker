import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { ItemOverview } from '../shared/types';
import {
  fitReferences,
  labelEnd,
  placeReferences,
  type ChartReference,
} from './chart-references';
import { formatMesos, formatMesosShort, roundMesos } from './format';
import { niceTicks } from './scale';

// The chart measures its real width, so one SVG unit is one screen pixel and text
// never scales up with the card. The height stays fixed.
const H = 184;
const PAD = { left: 50, right: 12, top: 12, bottom: 28 };
const PLOT_H = H - PAD.top - PAD.bottom;

// One column of the chart: a calendar day, or an hour on the 24-hour chart.
type Day = {
  date: Date; // the bucket's start
  label: string; // under the axis; empty where labels would crowd
  data: { low: number; median: number; high: number; count: number } | null;
  sold: { price: number; dayFraction: number }[]; // dayFraction: how far into the bucket
};

function startOfBucket(date: Date, bucket: ItemOverview['bucket']): Date {
  const d = new Date(date);
  if (bucket === 'hour') d.setMinutes(0, 0, 0);
  else d.setHours(0, 0, 0, 0);
  return d;
}

const HOUR_MS = 3_600_000;

// Which columns get a label: every one for a week, every third hour, every fifth day of a
// month (counted back from today, so today always has one).
function bucketLabel(date: Date, back: number, overview: ItemOverview): string {
  if (overview.bucket === 'hour') {
    if (back === 0) return 'Now';
    // Not right beside "Now", where the two would run into each other.
    if (back <= 2) return '';
    return date.getHours() % 3 === 0 ? `${String(date.getHours()).padStart(2, '0')}:00` : '';
  }
  if (back === 0) return 'Today';
  if (overview.days <= 7) return date.toLocaleDateString('en-US', { weekday: 'short' });
  return back % 5 === 0 ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
}

// One entry per bucket in the window, oldest first, whether scanned or not.
function buildDays(overview: ItemOverview, now: Date): Day[] {
  const hourly = overview.bucket === 'hour';
  const latest = startOfBucket(now, overview.bucket);
  const count = hourly ? overview.days * 24 : overview.days;
  const days: Day[] = [];
  for (let back = count - 1; back >= 0; back--) {
    const date = new Date(latest);
    if (hourly) date.setTime(latest.getTime() - back * HOUR_MS);
    else date.setDate(latest.getDate() - back);
    days.push({ date, label: bucketLabel(date, back, overview), data: null, sold: [] });
  }
  const byStart = new Map(days.map((d) => [d.date.getTime(), d]));
  const bucketOf = (at: Date) => byStart.get(startOfBucket(at, overview.bucket).getTime());
  for (const d of overview.daily) {
    const day = bucketOf(new Date(d.day));
    if (day) day.data = { low: d.low, median: d.median, high: d.high, count: d.count };
  }
  const bucketMs = hourly ? HOUR_MS : 86_400_000;
  for (const s of overview.soldPrices) {
    const at = new Date(s.at);
    const dayFraction = (at.getTime() - startOfBucket(at, overview.bucket).getTime()) / bucketMs;
    bucketOf(at)?.sold.push({ price: s.price, dayFraction });
  }
  return days;
}

// Made once and reused, like the formats in format.ts: every column is named on each draw.
const DAY_LONG = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
});
const DAY_SHORT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});

// "Sunday, Nov 1" for a day, "Sun, Nov 1, 15:00–16:00" for an hour.
function bucketName(date: Date, bucket: ItemOverview['bucket'], long: boolean): string {
  const day = (long && bucket === 'day' ? DAY_LONG : DAY_SHORT).format(date);
  if (bucket === 'day') return day;
  const hour = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
  return `${day}, ${hour(date.getHours())}–${hour(date.getHours() + 1)}`;
}

function range(low: number, high: number): string {
  return low === high ? formatMesos(low) : `${formatMesos(low)} – ${formatMesos(high)}`;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

// A reference line's label: "Target 4,000", "NPC pays 400".
function referenceName({ kind, value }: ChartReference): string {
  return `${kind === 'target' ? 'Target' : 'NPC pays'} ${formatMesosShort(value)}`;
}

type PriceChartProps = {
  overview: ItemOverview;
  now: Date; // when the data was loaded, so "today" stays fixed for this data across renders
  // The watch's target each, drawn as a line. What an NPC pays comes with the overview.
  target?: number | null;
};

export function PriceChart({ overview, now, target = null }: PriceChartProps) {
  const days = useMemo(() => buildDays(overview, now), [overview, now]);
  const [active, setActive] = useState<number | null>(null);
  const [plotRef, measured] = useWidth();

  const W = measured || 560;
  const colW = (W - PAD.left - PAD.right) / days.length;
  // Narrow columns (24 hours, 30 days) get narrower bands, so neighbours don't touch.
  const bandW = Math.min(10, colW * 0.45);

  const values = days.flatMap((d) => [
    ...(d.data ? [d.data.low, d.data.high] : []),
    ...d.sold.map((s) => s.price),
  ]);
  // Keep at least ±10% around the prices, so a tiny spread isn't stretched to fill the chart.
  let low = Math.min(...values);
  let high = Math.max(...values);
  const mid = (low + high) / 2;
  if (high - low < mid * 0.2) {
    low = mid * 0.9;
    high = mid * 1.1;
  }
  // Your target and what an NPC pays, as lines to read the prices against. An NPC that pays
  // nothing isn't one.
  const refs: ChartReference[] = [];
  if (target !== null) refs.push({ kind: 'target', value: target });
  if (overview.npcPrice !== null && overview.npcPrice > 0) {
    refs.push({ kind: 'npc', value: overview.npcPrice });
  }
  ({ low, high } = fitReferences(low, high, refs));
  const ticks = niceTicks(low, high);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const x = (i: number) => PAD.left + (i + 0.5) * colW;
  const y = (v: number) => PAD.top + PLOT_H - ((v - lo) / (hi - lo)) * PLOT_H;
  const bottom = PAD.top + PLOT_H;
  const placed = placeReferences(refs, lo, hi, y, PAD.top, bottom);

  // The median line is solid between scanned days next to each other. Across days with no
  // scan it carries on as a dashed bridge, so the trend reads as one line without the
  // guessed stretch looking like data.
  const runs: { x: number; y: number }[][] = [];
  const bridges: string[] = [];
  let previous: { i: number; x: number; y: number } | null = null;
  days.forEach((d, i) => {
    if (!d.data) return;
    const point = { i, x: x(i), y: y(d.data.median) };
    if (previous && previous.i === i - 1) runs[runs.length - 1].push(point);
    else {
      if (previous) bridges.push(`M${previous.x} ${previous.y}L${point.x} ${point.y}`);
      runs.push([point]);
    }
    previous = point;
  });
  const toPath = (run: { x: number; y: number }[]) =>
    run.map((p, j) => `${j ? 'L' : 'M'}${p.x} ${p.y}`).join('');
  const line = runs.map(toPath).join('');
  const bridge = bridges.join('');
  const scannedDays = days.filter((d) => d.data).length;

  const lastScanned = days.findLastIndex((d) => d.data !== null || d.sold.length > 0);

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * W;
    setActive(Math.min(days.length - 1, Math.max(0, Math.floor((svgX - PAD.left) / colW))));
  };

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const from = active ?? lastScanned;
    if (e.key === 'ArrowLeft') setActive(Math.max(0, from - 1));
    else if (e.key === 'ArrowRight') setActive(Math.min(days.length - 1, from + 1));
    else if (e.key === 'Escape') setActive(null);
    else return;
    e.preventDefault();
  };

  const day = active === null ? null : days[active];

  return (
    <figure className="price-chart">
      <figcaption className="chart-legend">
        <span>
          <i className="key key-line" />
          Typical for sale
        </span>
        <span>
          <i className="key key-band" />
          Cheapest to dearest
        </span>
        <span>
          <i className="key key-sold" />
          Sold
        </span>
      </figcaption>

      <div className="chart-plot" ref={plotRef}>
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={[
            overview.bucket === 'hour'
              ? `Prices for ${overview.name} over the last ${overview.days * 24} hours.`
              : `Prices for ${overview.name} over the last ${overview.days} days.`,
            ...refs.map((ref) => `${referenceName(ref)}.`),
            `Use the arrow keys to read each ${overview.bucket}.`,
          ].join(' ')}
          tabIndex={0}
          onPointerMove={onPointer}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive(lastScanned >= 0 ? lastScanned : null)}
          onBlur={() => setActive(null)}
          onKeyDown={onKey}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="axis" x={PAD.left - 8} y={y(t) + 4} textAnchor="end">
                {formatMesosShort(t)}
              </text>
            </g>
          ))}
          {days.map((d, i) =>
            d.label ? (
              <text key={d.label + i} className="axis" x={x(i)} y={H - 8} textAnchor="middle">
                {d.label}
              </text>
            ) : null,
          )}

          {/* Behind the prices, so a band or a dot on the line stays whole. */}
          {placed.map((ref) =>
            ref.on ? (
              <line
                key={`ref-${ref.kind}`}
                className={`ref-line ${ref.kind}`}
                x1={PAD.left}
                x2={W - PAD.right}
                y1={ref.lineY}
                y2={ref.lineY}
              />
            ) : null,
          )}

          {day ? (
            <line className="crosshair" x1={x(active!)} x2={x(active!)} y1={PAD.top} y2={bottom} />
          ) : null}

          {days.map((d, i) =>
            d.data ? (
              <rect
                key={`band${i}`}
                className="band"
                x={x(i) - bandW / 2}
                width={bandW}
                y={y(d.data.high) - 3}
                height={Math.max(6, y(d.data.low) - y(d.data.high) + 6)}
                rx={bandW / 2}
              />
            ) : null,
          )}

          {bridge ? (
            <path key={`gap${overview.name}`} className="median-gap" d={bridge} />
          ) : null}
          <path key={overview.name} className="median-line" d={line} pathLength={1} />

          {days.map((d, i) => {
            if (!d.data) return null;
            // With one scanned day there is no line at all, so its dot carries it alone.
            const alone = scannedDays === 1;
            return (
              <circle
                key={`m${i}`}
                className="median-dot"
                cx={x(i)}
                cy={y(d.data.median)}
                r={alone ? 6.5 : 5}
              />
            );
          })}
          {/* Sold prices as violet coins: a ring inside a filled disc. */}
          {days.flatMap((d, i) =>
            d.sold.map((s, j) => {
              const cx = PAD.left + (i + 0.15 + s.dayFraction * 0.7) * colW;
              const cy = y(s.price);
              return (
                <g key={`s${i}-${j}`} className="sold-coin">
                  <circle cx={cx} cy={cy} r={6.5} />
                  <circle cx={cx} cy={cy} r={3.25} className="ring" />
                </g>
              );
            }),
          )}

          {/* Labels last, over everything: the target's at the right end, where the newest
              prices are, and what an NPC pays at the left. A reference off the chart keeps only
              its label, at the edge it's past. */}
          {placed.map((ref) => (
            <text
              key={`ref-label-${ref.kind}`}
              className={`ref-label ${ref.kind}`}
              x={labelEnd(ref.kind) === 'left' ? PAD.left + 2 : W - PAD.right - 2}
              y={ref.labelY}
              textAnchor={labelEnd(ref.kind) === 'left' ? 'start' : 'end'}
            >
              {referenceName(ref)}
              {ref.on ? '' : `, ${ref.side}`}
            </text>
          ))}
        </svg>

        {day ? (
          <div
            className="chart-tip"
            style={{ left: `${(x(active!) / W) * 100}%` }}
            data-side={active! > days.length / 2 ? 'left' : 'right'}
          >
            <div className="tip-day">{bucketName(day.date, overview.bucket, true)}</div>
            {day.data ? (
              <>
                <div className="tip-row">
                  <i className="key key-line" />
                  <strong>{formatMesos(roundMesos(day.data.median))}</strong> typical
                </div>
                {day.data.low !== day.data.high ? (
                  <div className="tip-row">
                    <i className="key key-band" />
                    {range(day.data.low, day.data.high)}
                  </div>
                ) : null}
                <div className="tip-row muted-text">
                  {day.data.count} {day.data.count === 1 ? 'listing' : 'listings'} for sale
                </div>
              </>
            ) : (
              <div className="tip-row muted-text">No listings for sale seen</div>
            )}
            {day.sold.map((s, j) => (
              <div className="tip-row" key={j}>
                <i className="key key-sold" />
                <strong>{formatMesos(s.price)}</strong> sold
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <details className="chart-table">
        <summary>Show as table</summary>
        <table>
          <thead>
            <tr>
              <th>{overview.bucket === 'hour' ? 'Hour' : 'Day'}</th>
              <th>Typical</th>
              <th>Cheapest – dearest</th>
              <th>Listings</th>
              <th>Sold for</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => (
              <tr key={i}>
                <td>{bucketName(d.date, overview.bucket, false)}</td>
                <td className="num">{d.data ? formatMesos(roundMesos(d.data.median)) : '—'}</td>
                <td className="num">{d.data ? range(d.data.low, d.data.high) : '—'}</td>
                <td className="num">{d.data?.count ?? 0}</td>
                <td className="num">
                  {d.sold.length ? d.sold.map((s) => formatMesos(s.price)).join(', ') : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {refs.length > 0 ? (
          <p className="muted-text chart-table-refs">
            {refs.map(referenceName).join(' · ')}
            {overview.stacked ? ', each' : ''}
          </p>
        ) : null}
      </details>
    </figure>
  );
}
