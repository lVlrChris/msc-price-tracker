// The sound the scan panel plays when a watched item is at or below its target, and its
// settings. Stored in localStorage, which both windows share: a change in Settings counts
// from the next sound, even in the middle of a scan.

// Every .ogg in assets/sounds (Kenney's Interface Sounds, CC0; see License.txt there).
// import.meta.glob is Vite's: it finds the files when the app is built, so adding or
// removing a sound is just adding or removing the file.
const FILES = import.meta.glob<string>('./assets/sounds/*.ogg', {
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

// The sound that's playing or last played. One at a time: several rows reaching their
// target in one reading, or readings close together, would otherwise stack copies of the
// same sound on top of each other, which sounds louder and garbled rather than "more".
let current: HTMLAudioElement | null = null;

function isPlaying(audio: HTMLAudioElement | null): audio is HTMLAudioElement {
  // paused turns false the moment play() is called, and back to true if it fails.
  return audio !== null && !audio.paused && !audio.ended;
}

// Plays a sound at a slider position. Squared, because hearing isn't linear: on a straight
// scale almost all the change is in the slider's bottom quarter, while volume² makes each
// step sound about as big as the last. Never throws: a sound that can't play is skipped.
//
// While one is still playing, an alert is dropped (it already says "something's at your
// target"), but a preview from Settings starts over, so a new choice or volume is heard.
export function playWatchSound(
  sound: WatchSound | null = loadWatchSound(),
  volume = loadWatchVolume(),
  { restart = false } = {},
) {
  if (!sound || volume === 0) return;
  if (isPlaying(current)) {
    if (!restart) return;
    current.pause();
  }
  const audio = new Audio(sound.url);
  audio.volume = volume * volume;
  current = audio;
  audio.play().catch(() => {});
}
