// Pure helpers for prices and the chart, kept apart from React so they're easy to test.

export type MesoTier = 'copper' | 'gold' | 'bills' | 'sack';

// Which meso drop a price gets, the way the game drops bigger amounts as bigger loot.
export function mesoTier(mesos: number): MesoTier {
  if (mesos < 1_000) return 'copper';
  if (mesos < 100_000) return 'gold';
  if (mesos < 10_000_000) return 'bills';
  return 'sack';
}

// Round axis ticks (1, 2 or 5 times a power of ten) covering [low, high].
export function niceTicks(low: number, high: number, count = 3): number[] {
  if (!(high > low)) {
    const pad = Math.max(1, Math.abs(low) * 0.1);
    return niceTicks(low - pad, high + pad, count);
  }
  const raw = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let t = Math.floor(low / step) * step; t <= high + step / 2; t += step) ticks.push(t);
  if (ticks[ticks.length - 1] < high) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}
