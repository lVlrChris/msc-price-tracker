import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrainingSave } from '../../shared/types';
import { createSaver } from './training-run';
import { startTraining, withExp, withMap, type MapSession } from './training';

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
