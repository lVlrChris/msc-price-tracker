import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { ItemOverview } from '../shared/types';
import { formatMesos, formatMesosShort } from './format';
import { niceTicks } from './scale';

// The chart measures its real width, so one SVG unit is one screen pixel and text
// never scales up with the card. The height stays fixed.
const H = 220;
const PAD = { left: 50, right: 12, top: 12, bottom: 28 };
const PLOT_H = H - PAD.top - PAD.bottom;

type Day = {
  date: Date;
  label: string;
  data: { low: number; median: number; high: number; count: number } | null;
  sold: { price: number; dayFraction: number }[];
};

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

// One entry per calendar day in the window, oldest first, whether scanned or not.
function buildDays(overview: ItemOverview, now: Date): Day[] {
  const today = startOfDay(now);
  const days: Day[] = [];
  for (let back = overview.days - 1; back >= 0; back--) {
    const date = new Date(today);
    date.setDate(today.getDate() - back);
    const label = back === 0 ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'short' });
    days.push({ date, label, data: null, sold: [] });
  }
  const byDay = new Map(days.map((d) => [d.date.toDateString(), d]));
  for (const d of overview.daily) {
    const day = byDay.get(new Date(d.day).toDateString());
    if (day) day.data = { low: d.low, median: d.median, high: d.high, count: d.count };
  }
  for (const s of overview.soldPrices) {
    const at = new Date(s.at);
    const day = byDay.get(at.toDateString());
    const dayFraction = (at.getTime() - startOfDay(at).getTime()) / 86_400_000;
    day?.sold.push({ price: s.price, dayFraction });
  }
  return days;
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

// `now` is when the data was loaded, so "today" stays fixed for this data across renders.
export function PriceChart({ overview, now }: { overview: ItemOverview; now: Date }) {
  const days = useMemo(() => buildDays(overview, now), [overview, now]);
  const [active, setActive] = useState<number | null>(null);
  const [plotRef, measured] = useWidth();
  // useId() contains characters like « or : that don't survive inside url(#…); keep letters and digits.
  const washId = `wash${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const W = measured || 560;
  const colW = (W - PAD.left - PAD.right) / days.length;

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
  const ticks = niceTicks(low, high);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const x = (i: number) => PAD.left + (i + 0.5) * colW;
  const y = (v: number) => PAD.top + PLOT_H - ((v - lo) / (hi - lo)) * PLOT_H;
  const bottom = PAD.top + PLOT_H;

  // The median line breaks where a day has no scan, so missing data never looks flat.
  // Each unbroken run also gets a soft gold wash beneath it.
  const runs: { x: number; y: number }[][] = [];
  days.forEach((d, i) => {
    if (!d.data) return;
    const point = { x: x(i), y: y(d.data.median) };
    if (i > 0 && days[i - 1].data) runs[runs.length - 1].push(point);
    else runs.push([point]);
  });
  const toPath = (run: { x: number; y: number }[]) =>
    run.map((p, j) => `${j ? 'L' : 'M'}${p.x} ${p.y}`).join('');
  const line = runs.map(toPath).join('');
  // The wash: a wide, blurred gold stroke along each run's line, clipped to the area below
  // it. It hangs the same depth under high and low stretches and never reaches a baseline.
  const washRuns = runs.filter((run) => run.length > 1);
  const washLine = washRuns.map(toPath).join('');
  const washArea = washRuns
    .map(
      (run) =>
        `M${run[0].x} ${bottom}${run.map((p) => `L${p.x} ${p.y}`).join('')}L${run[run.length - 1].x} ${bottom}Z`,
    )
    .join('');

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
          aria-label={`Prices for ${overview.name} over the last ${overview.days} days. Use the arrow keys to read each day.`}
          tabIndex={0}
          onPointerMove={onPointer}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive(lastScanned >= 0 ? lastScanned : null)}
          onBlur={() => setActive(null)}
          onKeyDown={onKey}
        >
          <defs>
            <clipPath id={`${washId}clip`}>
              <path d={washArea} />
            </clipPath>
            <filter id={`${washId}blur`} x="-5%" y="-50%" width="110%" height="200%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
          </defs>

          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="axis" x={PAD.left - 8} y={y(t) + 4} textAnchor="end">
                {formatMesosShort(t)}
              </text>
            </g>
          ))}
          {days.map((d, i) => (
            <text key={d.label + i} className="axis" x={x(i)} y={H - 8} textAnchor="middle">
              {d.label}
            </text>
          ))}

          {washLine ? (
            <g clipPath={`url(#${washId}clip)`}>
              <path className="wash" d={washLine} filter={`url(#${washId}blur)`} />
            </g>
          ) : null}

          {day ? (
            <line className="crosshair" x1={x(active!)} x2={x(active!)} y1={PAD.top} y2={bottom} />
          ) : null}

          {days.map((d, i) =>
            d.data ? (
              <rect
                key={`band${i}`}
                className="band"
                x={x(i) - 5}
                width={10}
                y={y(d.data.high) - 3}
                height={Math.max(6, y(d.data.low) - y(d.data.high) + 6)}
                rx={5}
              />
            ) : null,
          )}

          <path key={overview.name} className="median-line" d={line} pathLength={1} />

          {days.map((d, i) => {
            if (!d.data) return null;
            // A day with no scanned neighbour has no line through it, so its dot carries it alone.
            const alone = !days[i - 1]?.data && !days[i + 1]?.data;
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
        </svg>

        {day ? (
          <div
            className="chart-tip"
            style={{ left: `${(x(active!) / W) * 100}%` }}
            data-side={active! > days.length / 2 ? 'left' : 'right'}
          >
            <div className="tip-day">
              {day.date.toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
              })}
            </div>
            {day.data ? (
              <>
                <div className="tip-row">
                  <i className="key key-line" />
                  <strong>{formatMesos(Math.round(day.data.median))}</strong> typical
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
              <th>Day</th>
              <th>Typical</th>
              <th>Cheapest – dearest</th>
              <th>Listings</th>
              <th>Sold for</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => (
              <tr key={i}>
                <td>
                  {d.date.toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </td>
                <td className="num">{d.data ? formatMesos(Math.round(d.data.median)) : '—'}</td>
                <td className="num">{d.data ? range(d.data.low, d.data.high) : '—'}</td>
                <td className="num">{d.data?.count ?? 0}</td>
                <td className="num">
                  {d.sold.length ? d.sold.map((s) => formatMesos(s.price)).join(', ') : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
