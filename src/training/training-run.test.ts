import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuickSlot, TrainingSave } from '../../shared/types';
import { createSaver, createTrainingRun, type TrainingGame } from './training-run';
import { startTraining, withExp, withMap, type MapSession } from './training';

// The quick slots as the test says they were read, instead of from pictures of them.
vi.mock('../vision/quick-slot-grid', () => ({ cutQuickSlots: (slots: unknown) => slots }));
vi.mock('./quick-slot-reader', () => ({
  createQuickSlotReader: (onSlots: (slots: QuickSlot[], at: number) => void) => ({ look: onSlots }),
}));

const at = (minutes: number) => minutes * 60_000;
const ants = { mapId: 1, name: 'Ant Tunnel', rawName: 'Ant Tunnel' };

function sessionOf(samples: { at: number; exp: number; percent: number }[]): MapSession {
  const start = withMap(startTraining(samples[0].at), ants, samples[0].at);
  return samples.reduce(withExp, start).current;
}

describe('createSaver', () => {
  const saveTraining = vi.fn<(save: TrainingSave) => Promise<number>>();
  const log = vi.fn();
  const onFailing = vi.fn();
  beforeEach(() => vi.stubGlobal('window', { shellApi: { saveTraining } }));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  const samples = [
    { at: at(0), exp: 100, percent: 1 },
    { at: at(1), exp: 200, percent: 2 },
  ];
  const later = [
    { at: at(3), exp: 200, percent: 2 },
    { at: at(4), exp: 300, percent: 3 },
  ];

  it('says once that saving fails, and once that it works again', async () => {
    const saver = createSaver(log, onFailing);
    saver.add(samples[1]);
    saveTraining.mockRejectedValueOnce(new Error('busy')).mockRejectedValueOnce(new Error('busy'));
    saveTraining.mockResolvedValue(7);
    for (const minute of [1, 2, 3]) await saver.save(sessionOf(samples), at(minute));
    expect(onFailing.mock.calls).toEqual([[true], [false]]);
    expect(log.mock.calls).toEqual([['Not saved: busy', 'error'], ['Saving works again']]);
    // Nothing read meanwhile was lost.
    expect(saveTraining.mock.lastCall![0].readings.map((r) => r.exp)).toEqual([100, 200]);
  });

  it('still saves a session that ended while saving failed, before the next one', async () => {
    const saver = createSaver(log, onFailing);
    saver.add(samples[1]);
    saveTraining.mockRejectedValueOnce(new Error('busy')).mockResolvedValue(7);
    await saver.save(sessionOf(samples), at(2));
    saver.reset(at(3));
    saver.add(later[1]);
    await saver.save(sessionOf(later), at(4));
    const saved = saveTraining.mock.calls.slice(1).map(([save]) => save);
    expect(saved.map(({ id, startedAt }) => [id, startedAt.getTime()])).toEqual([
      [null, at(0)],
      [null, at(3)],
    ]);
  });
});

describe('stopping training', () => {
  const saveTraining = vi.fn<(save: TrainingSave) => Promise<number>>();
  beforeEach(() => {
    vi.useFakeTimers({ now: at(0) });
    vi.stubGlobal('window', { shellApi: { saveTraining, latestTraining: async () => null } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  // A game that says what the test tells it to.
  function fakeGame() {
    type Told = (fact: unknown) => unknown;
    const listeners = new Map<string, Told>();
    let onPlace: Told = () => {};
    const game = {
      screen: {
        on: (fact: string, listener: Told) => {
          listeners.set(fact, listener);
          return () => listeners.delete(fact);
        },
        status: () => ({ kind: 'watching' }),
      },
      watcher: {
        current: () => ({ map: null }),
        minimap: () => null,
        subscribe: (listener: Told) => {
          onPlace = listener;
          return () => {};
        },
      },
    } as unknown as TrainingGame;
    const tell = async (fact: string, minute: number, rest: object) => {
      vi.setSystemTime(at(minute));
      await listeners.get(fact)!({ at: at(minute), ...rest });
    };
    return {
      game,
      enter: (map: typeof ants) => onPlace({ map }),
      exp: (minute: number, exp: number, percent: number) =>
        tell('exp', minute, { reading: { exp, percent } }),
      messages: (minute: number, lines: object[]) => tell('messages', minute, { lines }),
      potions: (minute: number, count: number) =>
        tell('quickSlots', minute, { area: [{ count, items: [{ id: 5, name: 'Red Potion' }] }] }),
    };
  }

  const cave = { mapId: 2, name: 'Drake Cave', rawName: 'Drake Cave' };
  const mesos = {
    kind: 'mesos',
    amount: 50,
    name: null,
    itemId: null,
    text: '+50',
    row: 0,
    opacity: 1,
    listed: true,
    sure: true,
  };

  it('within 5 minutes of a map change saves both maps', async () => {
    saveTraining.mockResolvedValueOnce(1).mockResolvedValue(2);
    const { game, enter, exp, messages, potions } = fakeGame();
    const run = createTrainingRun();
    run.start(game);
    enter(ants);
    await exp(0, 100, 1);
    await exp(0.1, 200, 2); // too soon after the start for a save of its own
    enter(cave);
    await exp(1, 200, 2);
    await messages(1, []);
    await messages(1.5, [mesos]);
    await messages(1.51, [mesos]);
    await potions(1.5, 100);
    await potions(1.52, 98);
    await exp(2, 500, 5);
    expect(run.state().training.away).not.toBeNull();
    expect(saveTraining).not.toHaveBeenCalled();

    vi.setSystemTime(at(3));
    await run.stop();
    const saved = saveTraining.mock.calls.map(([save]) => save);
    expect(saved).toMatchObject([
      { id: null, mapId: 1, expGained: 100, startedAt: new Date(at(0)), endedAt: new Date(at(1)) },
      { id: null, mapId: 2, expGained: 300, startedAt: new Date(at(1)), endedAt: new Date(at(3)) },
    ]);
    expect(saved[1].loot).toEqual({ mesos: 50, items: [] });
    expect(saved[1].used).toEqual([{ itemId: 5, name: 'Red Potion', count: 2 }]);
    expect(saved[1].readings.map((r) => r.exp)).toEqual([200, 500]);
  });

  it('on a trip that gained nothing saves only the map you left', async () => {
    saveTraining.mockResolvedValue(1);
    const { game, enter, exp } = fakeGame();
    const run = createTrainingRun();
    run.start(game);
    enter(ants);
    await exp(0, 100, 1);
    await exp(0.1, 200, 2);
    enter(cave);
    await exp(1, 200, 2);
    await run.stop();
    expect(saveTraining.mock.calls.map(([save]) => save.mapId)).toEqual([1]);
  });
});
