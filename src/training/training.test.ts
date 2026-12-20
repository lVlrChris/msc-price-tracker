import { describe, expect, it } from 'vitest';
import type { MapReading, SavedTraining } from '../../shared/types';
import type { MessageLine } from './message-reading';
import {
  addSample,
  averageHere,
  AWAY_GRACE_MS,
  msToLevel,
  neededExp,
  ratePerHour,
  rateSeries,
  resumeTraining,
  savedSession,
  settle,
  startProgress,
  startTraining,
  withExp,
  withFade,
  withMap,
  withMessages,
  withUsed,
  type ExpSample,
} from './training';

const MINUTE = 60_000;
const at = (minutes: number) => minutes * MINUTE;
const sample = (minutes: number, exp: number, percent: number): ExpSample => ({
  at: at(minutes),
  exp,
  percent,
});

// Real readings at level 23 (test/fixtures/training): it needs about 34,321.
const LEVEL_23 = [sample(0, 19248, 56.08), sample(1, 19276, 56.17), sample(2, 19315, 56.28)];

function progressOf(samples: ExpSample[]) {
  return samples.slice(1).reduce(addSample, startProgress(samples[0]));
}

describe('addSample', () => {
  it('adds what each reading gained', () => {
    const progress = progressOf(LEVEL_23);
    expect(progress.gained).toBe(19315 - 19248);
    expect(progress.points.map((p) => p.gained)).toEqual([0, 28, 67]);
  });

  it('narrows what the level needs to agree with every reading', () => {
    const progress = progressOf([...LEVEL_23, sample(3, 25583, 74.54)]);
    expect(Math.abs(neededExp(progress) - 34321)).toBeLessThan(10);
  });

  it('counts a level-up as the rest of the old level plus the new one', () => {
    const progress = progressOf([sample(0, 34000, 99.06), sample(1, 500, 1.2)]);
    expect(progress.levels).toBe(1);
    // 34,000 at 99.06% means the level needed about 34,322.
    expect(progress.gained).toBeGreaterThan(321 + 500 - 10);
    expect(progress.gained).toBeLessThan(321 + 500 + 10);
  });

  it('counts a small drop as a death, not as negative EXP', () => {
    const progress = progressOf([sample(0, 19248, 56.08), sample(1, 15816, 46.08)]);
    expect(progress).toMatchObject({ gained: 0, deaths: 1, lost: 3432, levels: 0 });
  });

  it('ignores a reading that moves EXP and percentage opposite ways', () => {
    const progress = startProgress(LEVEL_23[0]);
    expect(addSample(progress, sample(1, 19300, 50))).toBe(progress);
  });

  it('returns the same progress for the same reading', () => {
    const progress = startProgress(LEVEL_23[0]);
    expect(addSample(progress, { ...LEVEL_23[0], at: at(1) })).toBe(progress);
  });
});

describe('ratePerHour', () => {
  // 1,000 EXP a minute for ten minutes, then nothing for five.
  const steady = progressOf(
    Array.from({ length: 11 }, (_, m) => sample(m, 10000 + m * 1000, 10 + m)),
  );

  it('is the EXP gained over the window, an hour', () => {
    expect(ratePerHour(steady, at(10), 5 * MINUTE)).toBe(60_000);
  });

  it('falls when nothing is gained', () => {
    expect(ratePerHour(steady, at(15), 5 * MINUTE)).toBe(0);
  });

  it('uses the time since the start when that is shorter than the window', () => {
    expect(ratePerHour(steady, at(2), 5 * MINUTE)).toBe(60_000);
  });

  it('has no rate in the first minute', () => {
    expect(ratePerHour(steady, at(0.5), 5 * MINUTE)).toBeNull();
  });

  it('gives a point per step for the graph, and one at the end', () => {
    const series = rateSeries(steady, at(10.5), 5 * MINUTE, MINUTE);
    expect(series.map((p) => p.at / MINUTE)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10.5]);
  });

  it('can start the graph later, on the same points', () => {
    const series = rateSeries(steady, at(10.5), 5 * MINUTE, MINUTE, at(7.3));
    expect(series.map((p) => p.at / MINUTE)).toEqual([8, 9, 10, 10.5]);
  });

  it('says how long to the next level', () => {
    const progress = progressOf([sample(0, 20000, 50), sample(1, 21000, 52.5)]);
    // 40,000 needed, 19,000 to go at 60,000 an hour: 19 minutes.
    expect(msToLevel(progress, 60_000)).toBeCloseTo(at(19), -4);
  });
});

describe('map sessions', () => {
  const ants: MapReading = { mapId: 105050100, name: 'Ant Tunnel I', rawName: 'Ant Tunnel I' };
  const town: MapReading = { mapId: 102000000, name: 'Perion', rawName: 'Perion' };

  it('gives a session its map once the minimap is read', () => {
    const training = withMap(startTraining(0), ants, at(1));
    expect(training.current).toMatchObject({ map: ants, startedAt: 0 });
  });

  // Trains in the ants from 0 to 10 minutes, gaining 4000, then fades out at 11.
  function trainedInAnts() {
    let training = withMap(startTraining(0), ants, 0);
    training = withExp(training, sample(0, 1000, 1));
    training = withExp(training, sample(10, 5000, 5));
    return withFade(training, at(11));
  }

  it('keeps the session through a short trip to another map', () => {
    let training = withMap(trainedInAnts(), town, at(11.1));
    expect(training.current.map).toBe(ants);
    expect(training.away).toMatchObject({ since: at(11), next: { map: town } });

    training = withMap(withFade(training, at(13)), ants, at(13.1));
    training = withExp(training, sample(14, 6000, 6));
    expect(settle(training, at(20)).current).toMatchObject({ map: ants, startedAt: 0 });
    expect(training.away).toBeNull();
    expect(training.current.progress?.gained).toBe(5000);
    expect(training.earlier).toEqual([]);
  });

  it('ends the session where you left once you have stayed away', () => {
    let training = withMap(trainedInAnts(), town, at(11.1));
    training = withExp(training, sample(12, 5200, 5.2)); // a kill on the way
    expect(settle(training, at(15))).toBe(training);

    training = settle(training, at(16));
    expect(training.away).toBeNull();
    expect(training.current).toMatchObject({ map: town, startedAt: at(11) });
    expect(training.current.progress).toMatchObject({ gained: 200, start: { exp: 5000 } });
    expect(training.earlier).toHaveLength(1);
    expect(training.earlier[0].progress?.gained).toBe(4000);
  });

  it('starts the session in the map you end up in, from when you got there', () => {
    const hill: MapReading = { mapId: 1, name: 'Hill', rawName: 'Hill' };
    let training = withMap(trainedInAnts(), town, at(11.1));
    training = withMap(withFade(training, at(13)), hill, at(13.1));
    training = settle(training, at(30));
    expect(training.current).toMatchObject({ map: hill, startedAt: at(13) });
  });

  it('ends a trip at once when training stops', () => {
    const training = settle(withMap(trainedInAnts(), town, at(11.1)), at(12), true);
    expect(training.current.map).toBe(town);
    expect(training.earlier).toHaveLength(1);
  });

  it('leaves a map where nothing was gained right away', () => {
    let training = withMap(startTraining(0), town, 0);
    training = withExp(training, sample(0, 5000, 5));
    training = withMap(withFade(training, at(2)), ants, at(2.1));
    expect(training.away).toBeNull();
    expect(training.current).toMatchObject({ map: ants, startedAt: at(2) });
  });

  it('keeps the session through a fade back into the same map (a channel change)', () => {
    let training = withMap(startTraining(0), ants, 0);
    training = withExp(training, sample(0, 1000, 1));
    training = withFade(training, at(5));
    training = withMap(training, ants, at(5.1));
    expect(training.current.startedAt).toBe(0);
    expect(training.fadedAt).toBeNull();
  });

  it("doesn't keep a session that gained nothing", () => {
    let training = withMap(startTraining(0), town, 0);
    training = withExp(training, sample(0, 5000, 5));
    training = withMap(withFade(training, at(2)), ants, at(2));
    expect(training.earlier).toEqual([]);
  });
});

describe('averageHere', () => {
  const past = (id: number, from: number, to: number, expGained: number) => ({
    id,
    startedAt: new Date(at(from)),
    endedAt: new Date(at(to)),
    expGained,
  });

  it('is what the earlier sessions made an hour, together', () => {
    const sessions = [past(1, 0, 90, 9000), past(2, 100, 130, 7000)];
    expect(averageHere(sessions, at(200))).toEqual({ rate: 8000, sessions: 2 });
  });

  it('leaves out this session and ones too short to say much', () => {
    expect(averageHere([past(1, 0, 4, 9000), past(2, 10, 30, 100)], at(10))).toBeNull();
  });
});

describe('carrying on a saved session', () => {
  const ants: MapReading = { mapId: 105050100, name: 'Ant Tunnel I', rawName: 'Ant Tunnel I' };
  const town: MapReading = { mapId: 102000000, name: 'Perion', rawName: 'Perion' };
  // Ten minutes in the ants with a death and a level-up, saved last at 10.
  const samples = [
    sample(0, 30000, 87.41),
    sample(2, 31000, 90.32),
    sample(4, 28000, 81.58), // a death
    sample(6, 33000, 96.15),
    sample(8, 400, 1.1), // a level-up
    sample(10, 2400, 6.6),
  ];
  const saved: SavedTraining = {
    id: 7,
    map: ants,
    startedAt: new Date(0),
    endedAt: new Date(at(10)),
    loot: null,
    used: null,
    readings: samples.map((s) => ({ ...s, at: new Date(s.at), mesos: null })),
    before: [],
  };

  it('comes back as it was: the same figures and the same graph', () => {
    let live = withMap(startTraining(0), ants, 0);
    for (const s of samples) live = withExp(live, s);
    expect(savedSession(saved)).toEqual(live.current);
  });

  it('has its mesos over time back, also what came after the last reading', () => {
    const mesos = [0, 0, 120, 120, 300];
    const { loot } = savedSession({
      ...saved,
      loot: { mesos: 360, items: [] },
      endedAt: new Date(at(11)),
      readings: saved.readings.slice(0, 5).map((r, i) => ({ ...r, mesos: mesos[i] })),
    })!;
    expect(loot!.points.map((p) => p.gained)).toEqual([0, 120, 300, 360]);
    expect(loot!.points.at(-1)!.at).toBe(at(11));
  });

  it('has no mesos rate from before they were saved over time', () => {
    const { loot } = savedSession({ ...saved, loot: { mesos: 5852, items: [] } })!;
    expect(ratePerHour(loot!, at(12), 5 * MINUTE)).toBe(0);
  });

  it('has the last hour back, with what came before it in other maps', () => {
    let live = withMap(startTraining(at(-30)), town, at(-30));
    const earlier = [sample(-30, 28000, 81.58), sample(-5, 30000, 87.41)];
    for (const s of earlier) live = withExp(live, s);
    live = withMap(live, ants, 0);
    for (const s of samples) live = withExp(live, s);
    const before = earlier.map((s) => ({ ...s, at: new Date(s.at) }));
    expect(resumeTraining({ ...saved, before }, at(11))!.hour).toEqual(live.hour);
  });

  it('has nothing to carry on without readings', () => {
    expect(savedSession({ ...saved, readings: [] })).toBeNull();
  });

  it('carries on a session that ended less than the grace ago, not one older', () => {
    expect(resumeTraining(saved, at(10) + AWAY_GRACE_MS - 1)).not.toBeNull();
    expect(resumeTraining(saved, at(10) + AWAY_GRACE_MS)).toBeNull();
  });

  it('goes on in the same map, counting what was gained in between', () => {
    let training = resumeTraining(saved, at(12))!;
    training = withMap(training, ants, at(12));
    training = withExp(training, sample(12, 3400, 9.35));
    expect(training.away).toBeNull();
    expect(training.current).toMatchObject({ map: ants, startedAt: 0 });
    expect(training.current.progress?.gained).toBe(savedSession(saved)!.progress!.gained + 1000);
  });

  it('is a trip away from when it ended, when another map is read', () => {
    let training = withMap(resumeTraining(saved, at(12))!, town, at(12));
    expect(training.away).toMatchObject({ since: at(10), next: { map: town } });
    training = settle(training, at(10) + AWAY_GRACE_MS);
    expect(training.current).toMatchObject({ map: town, startedAt: at(10) });
    expect(training.earlier[0].map).toBe(ants);
  });
});

describe('withMessages', () => {
  const ants: MapReading = { mapId: 1, name: 'Ant Tunnel', rawName: 'Ant Tunnel' };
  const town: MapReading = { mapId: 2, name: 'Henesys', rawName: 'Henesys' };
  const message = (over: Partial<MessageLine>): MessageLine => ({
    kind: 'mesos',
    amount: 60,
    name: null,
    itemId: null,
    tab: null,
    text: '',
    row: 0,
    opacity: 1,
    listed: true,
    sure: true,
    ...over,
  });
  const tooth = message({ kind: 'item', amount: 1, name: "Fire Boar's Tooth", itemId: 9 });
  const start = withMap(startTraining(0), ants, 0);

  it('adds up mesos and items, in the order they first dropped', () => {
    const ore = message({ kind: 'item', amount: 2, name: 'Iron Ore', itemId: 3 });
    const training = withMessages(
      withMessages(start, [message({}), tooth], at(1)),
      [ore, tooth, message({ amount: 15 })],
      at(2),
    );
    expect(training.current.loot).toEqual({
      mesos: 75,
      items: [
        { itemId: 9, name: "Fire Boar's Tooth", count: 2 },
        { itemId: 3, name: 'Iron Ore', count: 2 },
      ],
      points: [
        { at: at(1), gained: 0 },
        { at: at(1), gained: 60 },
        { at: at(2), gained: 75 },
      ],
    });
  });

  it('leaves out what the reader is unsure of, what you lose, and EXP', () => {
    const doubtful = message({ amount: 8219214, sure: false });
    const training = withMessages(
      start,
      [doubtful, { ...tooth, kind: 'lost' }, message({ kind: 'exp' })],
      at(1),
    );
    expect(training.current.loot).toMatchObject({ mesos: 0, items: [] });
    expect(withMessages(training, [message({ kind: 'exp' })], at(2))).toBe(training);
  });

  it('counts a stack of throwing stars as one', () => {
    const stars = message({
      kind: 'item',
      amount: 500,
      name: 'Subi Throwing-Stars',
      itemId: 2070000,
    });
    const training = withMessages(start, [stars], at(1));
    expect(training.current.loot?.items).toMatchObject([{ count: 1 }]);
  });

  it("keeps a trip's buying and selling out of the session you left", () => {
    let training = withExp(withMessages(start, [tooth], at(0)), LEVEL_23[0]);
    training = withMap(withExp(training, LEVEL_23[1]), town, at(2));
    training = withMessages(training, [message({ amount: 5000 })], at(2.5));
    expect(withMap(training, ants, at(3)).current.loot).toMatchObject({ mesos: 0 });
    // Stay, and it belongs to the map you're in.
    const stayed = settle(training, at(2) + AWAY_GRACE_MS);
    expect(stayed.current.loot).toMatchObject({ mesos: 5000, items: [] });
    expect(stayed.earlier[0].loot?.items).toHaveLength(1);
  });
});

describe('withUsed', () => {
  const ants: MapReading = { mapId: 1, name: 'Ant Tunnel', rawName: 'Ant Tunnel' };
  const town: MapReading = { mapId: 2, name: 'Henesys', rawName: 'Henesys' };
  const meat = { itemId: 2010003, name: 'Meat', count: 1 };
  const start = withMap(startTraining(0), ants, 0);

  it('adds up what was used, and tells nothing used from nothing read', () => {
    expect(start.current.used).toBeNull();
    const none = withUsed(start, []);
    expect(none.current.used).toEqual([]);
    expect(withUsed(none, [])).toBe(none);
    expect(withUsed(withUsed(none, [meat]), [meat]).current.used).toEqual([{ ...meat, count: 2 }]);
  });

  it("keeps a trip's use out of the session you left", () => {
    let training = withExp(withUsed(start, [meat]), LEVEL_23[0]);
    training = withMap(withExp(training, LEVEL_23[1]), town, at(2));
    training = withUsed(training, [meat, meat]);
    expect(withMap(training, ants, at(3)).current.used).toEqual([meat]);
    const stayed = settle(training, at(2) + AWAY_GRACE_MS);
    expect(stayed.current.used).toEqual([{ ...meat, count: 2 }]);
    expect(stayed.earlier[0].used).toEqual([meat]);
  });
});
