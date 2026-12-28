import { saveTheme, THEMES, type Theme } from './theme';

type Props = {
  theme: Theme;
  onTheme: (theme: Theme) => void;
};

// Settings → Appearance: a tile per theme, with a bit of the app in that theme's colours.
export function AppearanceSettings({ theme, onTheme }: Props) {
  return (
    <dl className="settings-list">
      <div className="setting">
        <dt id="theme-label">Theme</dt>
        <dd>
          <div className="theme-tiles" role="group" aria-labelledby="theme-label">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className="theme-tile"
                aria-pressed={theme === t.id}
                onClick={() => {
                  onTheme(t.id);
                  saveTheme(t.id);
                }}
              >
                <ThemeSample theme={t.id} />
                <span className="setting-value">{t.label}</span>
                <span className="setting-help">{t.help}</span>
              </button>
            ))}
          </div>
        </dd>
      </div>
    </dl>
  );
}

// Two list rows, the first one selected. data-theme gives this element the theme's own values
// from index.css, whichever theme the app is in.
function ThemeSample({ theme }: { theme: Theme }) {
  return (
    <span className="theme-sample" data-theme={theme} aria-hidden="true">
      <span className="theme-sample-row selected">
        <span className="theme-sample-icon" />
        Elixir
        <span className="theme-sample-price num">4,500</span>
      </span>
      <span className="theme-sample-row">
        <span className="theme-sample-icon" />
        Iron Ore
        <span className="theme-sample-price num">299</span>
      </span>
    </span>
  );
}
