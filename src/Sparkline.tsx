import type { Trend } from './trend';

const WIDTH = 96;
const HEIGHT = 26;
const PAD = 3; // room for the end dot

// A trend line for the Prices list. Decorative: the change is written beside it. Days with
// no listings are skipped, so the line joins the days it knows about.
export function Sparkline({ trend }: { trend: Trend }) {
  const known = trend.points.flatMap((price, day) => (price === null ? [] : [{ price, day }]));
  const prices = known.map((point) => point.price);
  const low = Math.min(...prices);
  const span = Math.max(...prices) - low || 1; // a level line has no height to scale
  const lastDay = trend.points.length - 1;

  const coords = known.map(({ price, day }) => ({
    x: PAD + (day / lastDay) * (WIDTH - PAD * 2),
    y: HEIGHT - PAD - ((price - low) / span) * (HEIGHT - PAD * 2),
  }));
  const end = coords[coords.length - 1];

  return (
    <svg
      className={`sparkline ${trend.direction}`}
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
    >
      <polyline points={coords.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} />
      <circle cx={end.x} cy={end.y} r="2.6" />
    </svg>
  );
}
