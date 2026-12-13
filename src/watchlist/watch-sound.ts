// The sound the scan panel plays when a watched item is at or below its target, and its
// settings. Stored in localStorage, which both windows share: a change in Settings counts
// from the next sound, even in the middle of a scan.

import { nextNote, playbackRate, START } from './sound-combo';

// Every .ogg in assets/sounds (Kenney's Interface Sounds, CC0; see License.txt there).
// import.meta.glob is Vite's: it finds the files when the app is built, so adding or
// removing a sound is just adding or removing the file.
const FILES = import.meta.glob<string>('../assets/sounds/*.ogg', {
  eager: true,
  query: '?url',
  import: 'default',
});

export type WatchSound = { id: string; label: string; url: string };

// "confirmation_001" becomes "Confirmation 1".
function labelOf(id: string): string {
  const [word, number] = id.split('_');
  const name = word.charAt(0).toUpperCase() + word.slice(1);
  return number ? `${name} ${Number(number)}` : name;
}

export const WATCH_SOUNDS: WatchSound[] = Object.entries(FILES)
  .map(([path, url]) => {
    const id = path.slice(path.lastIndexOf('/') + 1, -'.ogg'.length);
    return { id, label: labelOf(id), url };
  })
  .sort((a, b) => a.label.localeCompare(b.label));

const SOUND_KEY = 'watchSound';
const VOLUME_KEY = 'watchSoundVolume';
const DEFAULT_SOUND = 'confirmation_001';
const DEFAULT_VOLUME = 0.6;

// The chosen sound, or null when it's off (or the chosen file is gone).
export function loadWatchSound(): WatchSound | null {
  const id = localStorage.getItem(SOUND_KEY) ?? DEFAULT_SOUND;
  return WATCH_SOUNDS.find((sound) => sound.id === id) ?? null;
}

// null turns the sound off.
export function saveWatchSound(id: string | null) {
  localStorage.setItem(SOUND_KEY, id ?? 'off');
}

// The volume slider's position, 0 to 1.
export function loadWatchVolume(): number {
  const stored = Number(localStorage.getItem(VOLUME_KEY) ?? DEFAULT_VOLUME);
  return Number.isFinite(stored) ? Math.min(1, Math.max(0, stored)) : DEFAULT_VOLUME;
}

export function saveWatchVolume(volume: number) {
  localStorage.setItem(VOLUME_KEY, String(volume));
}

// Notes playing or waiting to play, so a preview from Settings can silence them.
const playing = new Set<HTMLAudioElement>();
const waiting = new Set<ReturnType<typeof setTimeout>>();
let combo = START;

function stopAll() {
  for (const timer of waiting) clearTimeout(timer);
  waiting.clear();
  for (const audio of playing) audio.pause();
  playing.clear();
  combo = START;
}

function playNote(sound: WatchSound, volume: number, semitones: number) {
  const audio = new Audio(sound.url);
  // Volume squared, because hearing isn't linear: on a straight scale almost all the change
  // is in the slider's bottom quarter, while volume² makes each step sound about as big as
  // the last.
  audio.volume = volume * volume;
  // Faster playback with pitch correction off: higher, like a tape sped up. Each note is a
  // little shorter too, which suits a run.
  audio.preservesPitch = false;
  audio.playbackRate = playbackRate(semitones);
  playing.add(audio);
  audio.addEventListener('ended', () => playing.delete(audio));
  audio.play().catch(() => playing.delete(audio));
}

// Plays the alert sound at a slider position. Never throws: a sound that can't play is
// skipped.
//
// Alerts close together climb in pitch as a combo (see sound-combo.ts). A preview from
// Settings stops whatever is playing and plays the sound as it is, so a new choice or
// volume is heard plainly.
export function playWatchSound(
  sound: WatchSound | null = loadWatchSound(),
  volume = loadWatchVolume(),
  { restart = false } = {},
) {
  if (!sound || volume === 0) return;
  if (restart) {
    stopAll();
    playNote(sound, volume, 0);
    return;
  }
  const next = nextNote(combo, performance.now());
  if (!next) return;
  combo = next.state;
  const { delayMs, semitones } = next.note;
  if (delayMs === 0) {
    playNote(sound, volume, semitones);
    return;
  }
  const timer = setTimeout(() => {
    waiting.delete(timer);
    playNote(sound, volume, semitones);
  }, delayMs);
  waiting.add(timer);
}
