import { describe, expect, it } from 'vitest';
import { lastHour } from './last-hour';
import { startTraining, withExp, type ExpSample } from './training';

const at = (minutes: number) => minutes * 60_000;
// [minutes, percent], at a level that needs 10,000 EXP.
function trained(...readings: [number, number][]) {
  const samples = readings.map(([minutes, percent]): ExpSample => ({
    at: at(minutes),
    exp: percent * 100,
    percent,
  }));
  return samples.reduce(withExp, startTraining(0)).hour!;
}

describe('lastHour', () => {
  it('says how long it covers until that is an hour', () => {
    const hour = trained([0, 40], [10, 41], [12, 41.5]);
    expect(lastHour(hour, 41.5, at(12))).toEqual({
      gained: 1.5,
      over: at(12),
      levelUps: 0,
      levelledAt: null,
      deaths: 0,
    });
  });

  it('then counts from where the bar was an hour ago', () => {
    const hour = trained([0, 40], [20, 42], [50, 45], [90, 49]);
    expect(lastHour(hour, 49, at(90))).toMatchObject({ gained: 7, over: null });
  });

  it('shrinks over a break', () => {
    const hour = trained([0, 40], [50, 45]);
    expect(lastHour(hour, 45, at(200))).toMatchObject({ gained: 0, over: null });
  });

  it('knows of a level-up for an hour, then counts from the last mark again', () => {
    const soon = trained([0, 90], [10, 2], [12, 3]);
    expect(lastHour(soon, 3, at(15))).toMatchObject({ levelUps: 1, levelledAt: at(10) });
    const later = trained([0, 90], [10, 2], [14, 5], [75, 12]);
    expect(lastHour(later, 12, at(75))).toMatchObject({ levelUps: 0, gained: 7, over: null });
  });

  it('goes below zero when deaths cost more than was gained', () => {
    const hour = trained([0, 40], [10, 42], [12, 32], [20, 33]);
    expect(lastHour(hour, 33, at(20))).toMatchObject({ gained: -7, deaths: 1 });
    expect(lastHour(hour, 33, at(80))).toMatchObject({ deaths: 0 });
  });

  it('keeps little more than an hour of marks', () => {
    const readings = Array.from({ length: 3000 }, (_, i): [number, number] => [i / 10, i / 50]);
    expect(trained(...readings).marks.length).toBeLessThan(62 * 6);
  });
});
