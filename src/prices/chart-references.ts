// Reference lines on the price chart: your watch target and what an NPC pays. Pure, so the
// chart's choices about them are unit-tested.

export type ChartReference = { kind: 'target' | 'npc'; value: number };

// How far a reference may stretch the price axis: to at most this many times the prices' own
// span. Further and the prices would get squashed (Iron Ore at 299 to 666 with an NPC paying
// 20 went to an axis of 0 to 1,000), so that reference stays off the chart and its label sits
// at the edge. Your target may stretch it further, since it's the line you act on: the prices
// keep at least half the chart for it, and two thirds for what an NPC pays.
const MAX_STRETCH: Record<ChartReference['kind'], number> = { target: 2, npc: 1.5 };

// The axis range [low, high] widened to take in the references that fit, measured against the
// prices' own span so that two references can't stretch it twice over.
export function fitReferences(
  low: number,
  high: number,
  refs: ChartReference[],
): { low: number; high: number } {
  const span = high - low;
  let fitLow = low;
  let fitHigh = high;
  for (const { kind, value } of refs) {
    const nextLow = Math.min(fitLow, value);
    const nextHigh = Math.max(fitHigh, value);
    if (nextHigh - nextLow <= span * MAX_STRETCH[kind]) {
      fitLow = nextLow;
      fitHigh = nextHigh;
    }
  }
  return { low: fitLow, high: fitHigh };
}

// Where a reference's label goes, in the chart's pixels (y grows downward):
// - on: on the chart, with its line at `lineY` and the label just above it, or just below when
//   it would hit the label of the reference above it, or the top of the plot
// - off: outside the axis range, with no line and the label at the plot's top or bottom edge
export type PlacedReference = ChartReference &
  (
    | { on: true; lineY: number; labelY: number }
    | { on: false; side: 'above' | 'below'; labelY: number }
  );

const LABEL_H = 13; // a label's line height at the chart's 11.5px
const GAP = 4; // between a label's baseline and its line

// Which end of the plot a reference's label sits at: the target at the right, by the newest
// prices it's compared with, and what an NPC pays at the left, so the two never meet.
export function labelEnd(kind: ChartReference['kind']): 'left' | 'right' {
  return kind === 'npc' ? 'left' : 'right';
}

export function placeReferences(
  refs: ChartReference[],
  lo: number, // the axis's ends, after rounding to ticks
  hi: number,
  y: (value: number) => number,
  top: number, // the plot's top and bottom edges
  bottom: number,
): PlacedReference[] {
  const labels: { y: number; end: 'left' | 'right' }[] = []; // the labels placed so far
  const lines: number[] = []; // the lines drawn so far, which cross the whole plot
  // A label at this baseline would touch another label at the same end, or have a line run
  // through its letters.
  const clashes = (labelY: number, end: 'left' | 'right') =>
    labels.some((taken) => taken.end === end && Math.abs(labelY - taken.y) < LABEL_H) ||
    lines.some((lineY) => lineY > labelY - LABEL_H + 2 && lineY < labelY + 3);

  // Highest first, so each label only has to keep clear of those above it.
  const sorted = [...refs].sort((a, b) => b.value - a.value);
  const placed: PlacedReference[] = [];
  const offBelow: ChartReference[] = [];
  for (const ref of sorted) {
    const end = labelEnd(ref.kind);
    if (ref.value > hi) {
      // Off the top: at the top edge, below any label already there.
      let labelY = top + LABEL_H - 2;
      while (clashes(labelY, end)) labelY += LABEL_H;
      placed.push({ ...ref, on: false, side: 'above', labelY });
      labels.push({ y: labelY, end });
    } else if (ref.value < lo) {
      offBelow.push(ref);
    } else {
      const lineY = y(ref.value);
      const over = lineY - GAP;
      const under = lineY + GAP + LABEL_H - 3;
      const inTop = (labelY: number) => labelY - LABEL_H >= top - 2;
      // Under its line only while it stays in the plot: below it are the day labels.
      const inBottom = (labelY: number) => labelY <= bottom - 1;
      let labelY = over;
      if (clashes(over, end) || !inTop(over)) {
        if (!clashes(under, end) && inBottom(under)) labelY = under;
        else {
          // Two lines close together at the bottom: up past the one above, clear of it.
          let up = over - LABEL_H;
          while (inTop(up) && clashes(up, end)) up -= LABEL_H;
          labelY = inTop(up) ? up : under;
        }
      }
      placed.push({ ...ref, on: true, lineY, labelY });
      labels.push({ y: labelY, end });
      lines.push(lineY);
    }
  }
  // Off the bottom: the lowest at the very bottom, each next one up, and clear of any label of
  // a line near the bottom.
  for (const ref of offBelow.reverse()) {
    const end = labelEnd(ref.kind);
    let labelY = bottom - GAP;
    while (clashes(labelY, end)) labelY -= LABEL_H;
    placed.push({ ...ref, on: false, side: 'below', labelY });
    labels.push({ y: labelY, end });
  }
  return placed;
}
