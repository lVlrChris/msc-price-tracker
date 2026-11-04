// The app's colour themes, picked in Settings. A theme is a set of values for the colour
// variables in index.css; this file only says which one <html> uses.
//
// The choice lives in localStorage, which every window shares. A window reads it as it
// starts, and open windows hear about a change through the `storage` event. That event
// never fires in the window that made the change, so saveTheme applies it there itself.

export type Theme = 'ellinia' | 'perion';

export const THEMES: { id: Theme; label: string; help: string }[] = [
  { id: 'ellinia', label: 'Ellinia', help: 'Green graphite with lime prices.' },
  { id: 'perion', label: 'Perion', help: 'Warm graphite with sand prices.' },
];

const THEME_KEY = 'theme';
const DEFAULT_THEME: Theme = 'ellinia';

// Anything else that's stored (an old value, nothing yet) falls back to the default.
export function toTheme(value: string | null): Theme {
  return THEMES.find((theme) => theme.id === value)?.id ?? DEFAULT_THEME;
}

export function loadTheme(): Theme {
  return toTheme(localStorage.getItem(THEME_KEY));
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export function saveTheme(theme: Theme) {
  localStorage.setItem(THEME_KEY, theme);
  applyTheme(theme);
}

// Every window calls this once as it starts.
export function followTheme() {
  applyTheme(loadTheme());
  window.addEventListener('storage', (event) => {
    if (event.key === THEME_KEY) applyTheme(toTheme(event.newValue));
  });
}
