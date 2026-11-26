// Alerts close together play as a combo, the way games do with coins or hits: each one a
// step higher than the last. The steps climb a major scale, which sounds like a tune going
// up rather than a siren, and stop at the octave. Alerts in the same reading arrive in the
// same instant, so each waits its turn a little after the one before, which turns a chord
// into a run of rising notes.
//
// Kept apart from the audio so the timing can be tested with plain numbers.

// Semitones above the sound's own pitch, one per step. 12 is the octave, where it stays.
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];

// Quiet this long after the last note and the combo starts again from the bottom.
export const COMBO_RESET_MS = 2000;
// Time between notes that arrive together.
export const NOTE_SPACING_MS = 110;
// A big reading could queue a long tail of notes; past this much waiting, the rest are
// dropped. The run already says "lots of things".
export const MAX_DELAY_MS = 1000;

export type ComboState = { step: number; lastStartAt: number };

export type ComboNote = { delayMs: number; semitones: number };

export const START: ComboState = { step: -1, lastStartAt: -Infinity };

// The next note for an alert at `now`, and the state after it; null when it's dropped.
export function nextNote(
  state: ComboState,
  now: number,
): { note: ComboNote; state: ComboState } | null {
  const fresh = now - state.lastStartAt > COMBO_RESET_MS;
  const startAt = fresh ? now : Math.max(now, state.lastStartAt + NOTE_SPACING_MS);
  if (startAt - now > MAX_DELAY_MS) return null;
  const step = fresh ? 0 : state.step + 1;
  const semitones = SCALE[Math.min(step, SCALE.length - 1)];
  return { note: { delayMs: startAt - now, semitones }, state: { step, lastStartAt: startAt } };
}

// A pitch change as a playback speed: an octave up is twice as fast.
export function playbackRate(semitones: number): number {
  return 2 ** (semitones / 12);
}
