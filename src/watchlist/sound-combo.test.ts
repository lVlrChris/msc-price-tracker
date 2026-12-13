import { describe, expect, it } from 'vitest';
import {
  COMBO_RESET_MS,
  MAX_DELAY_MS,
  NOTE_SPACING_MS,
  nextNote,
  playbackRate,
  START,
  type ComboNote,
} from './sound-combo';

// Alerts at these times, the notes they give (null for dropped).
function play(times: number[]): (ComboNote | null)[] {
  let state = START;
  return times.map((now) => {
    const next = nextNote(state, now);
    if (!next) return null;
    state = next.state;
    return next.note;
  });
}

describe('nextNote', () => {
  it('plays a lone alert at once, at its own pitch', () => {
    expect(play([5000])).toEqual([{ delayMs: 0, semitones: 0 }]);
  });

  it('spreads alerts from one reading into rising notes', () => {
    expect(play([1000, 1000, 1000])).toEqual([
      { delayMs: 0, semitones: 0 },
      { delayMs: NOTE_SPACING_MS, semitones: 2 },
      { delayMs: 2 * NOTE_SPACING_MS, semitones: 4 },
    ]);
  });

  it('keeps climbing across readings close together', () => {
    expect(play([0, 800, 1600]).map((note) => note?.semitones)).toEqual([0, 2, 4]);
  });

  it('starts again from the bottom after a quiet spell', () => {
    expect(play([0, 500, 500 + COMBO_RESET_MS + 1]).map((note) => note?.semitones)).toEqual([
      0, 2, 0,
    ]);
  });

  it('stays at the octave', () => {
    const notes = play(Array.from({ length: 12 }, (_, i) => i * 500));
    expect(notes.map((note) => note?.semitones)).toEqual([
      0, 2, 4, 5, 7, 9, 11, 12, 12, 12, 12, 12,
    ]);
  });

  it('drops notes that would wait too long', () => {
    const notes = play(Array.from({ length: 20 }, () => 0));
    const kept = notes.filter((note) => note !== null);
    expect(kept.length).toBe(Math.floor(MAX_DELAY_MS / NOTE_SPACING_MS) + 1);
    expect(notes.at(-1)).toBeNull();
  });
});

describe('playbackRate', () => {
  it('doubles for an octave', () => {
    expect(playbackRate(0)).toBe(1);
    expect(playbackRate(12)).toBe(2);
  });
});
