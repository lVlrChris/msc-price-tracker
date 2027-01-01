import { typicalPrice } from '../prices/verdict';
import { formatMesosShort } from '../ui/format';

// Where the week's listings and your own price sit on the selling view's price line
// (docs/own-shop-plan.md). Pure, so it's unit-tested: PriceLine.tsx only draws this.

// The line stops at twice the typical price. A few dear listings would otherwise squash the cheap
// end, which is where you pick your price; they're counted instead.
const DEAR = 2;
const EDGE = 0.08; // room at either end, as a part of the span
const MIN_SPAN = 0.1; // of the dearest price, so near-equal prices don't look far apart
const STEP = 2; // percent of the line a dot takes, so dots closer than that stack
const MAX_LEVEL = 3; // a stack stops growing at four dots

export type PriceLineMarks = {
  dots: { at: number; level: number }[]; // `at` in percent along the line, `level` up the stack
  yours: number | null; // in percent
  dearer: number; // listings past the end of the line
};

// `unitPrices` each, cheapest first. Null without any: there's nothing to compare with.
export function priceLine(unitPrices: number[], yours: number | null): PriceLineMarks | null {
  const typical = typicalPrice(unitPrices);
  if (typical === null) return null;
  const shown = unitPrices.filter((price) => price <= typical * DEAR);
  const all = yours === null ? shown : [...shown, yours];
  const low = Math.min(...all);
  const high = Math.max(...all);
  const span = Math.max(high - low, high * MIN_SPAN);
  const start = (low + high) / 2 - span * (0.5 + EDGE);
  const at = (price: number) => ((price - start) / (span * (1 + 2 * EDGE))) * 100;

  const stacks = new Map<number, number>();
  const dots: PriceLineMarks['dots'] = [];
  for (const price of shown) {
    const spot = Math.round(at(price) / STEP);
    const level = stacks.get(spot) ?? 0;
    stacks.set(spot, level + 1);
    if (level <= MAX_LEVEL) dots.push({ at: spot * STEP, level });
  }
  return {
    dots,
    yours: yours === null ? null : at(yours),
    dearer: unitPrices.length - shown.length,
  };
}

// A price each: two decimals below 10 mesos, whole mesos above, as the Inventory tab writes them.
export const each = (mesos: number) =>
  mesos < 10 ? mesos.toFixed(2) : formatMesosShort(Math.round(mesos));
