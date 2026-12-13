import { useEffect, useState } from 'react';

// Minimise, maximise and close, drawn by the app: the main window has no Windows frame
// (frame: false in electron/main.ts), so the top bar is its title bar. Only the main process
// can act on a window, so each button asks it over IPC.
// See docs/learning/e8-overlay-and-frameless-windows.md.
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  // Like Windows' own buttons, the glyphs go quiet while another window is in front.
  const [focused, setFocused] = useState(() => document.hasFocus());

  useEffect(() => {
    let live = true;
    void window.shellApi.isWindowMaximized().then((now) => {
      if (live) setMaximized(now);
    });
    const stop = window.shellApi.onWindowMaximized(setMaximized);
    return () => {
      live = false;
      stop();
    };
  }, []);

  useEffect(() => {
    const focus = () => setFocused(true);
    const blur = () => setFocused(false);
    window.addEventListener('focus', focus);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', blur);
    };
  }, []);

  return (
    <div className={focused ? 'window-controls' : 'window-controls inactive'}>
      <button
        className="window-button"
        aria-label="Minimise"
        title="Minimise"
        onClick={() => void window.shellApi.minimizeWindow()}
      >
        <Glyph>
          <path d="M0 5.5h10" />
        </Glyph>
      </button>
      <button
        className="window-button"
        aria-label={maximized ? 'Restore' : 'Maximise'}
        title={maximized ? 'Restore' : 'Maximise'}
        onClick={() => void window.shellApi.toggleMaximizeWindow()}
      >
        {maximized ? (
          <Glyph>
            <rect x="0.5" y="2.5" width="7" height="7" />
            <path d="M2.5 2.5v-2h7v7h-2" />
          </Glyph>
        ) : (
          <Glyph>
            <rect x="0.5" y="0.5" width="9" height="9" />
          </Glyph>
        )}
      </button>
      <button
        className="window-button close"
        aria-label="Close"
        title="Close"
        onClick={() => void window.shellApi.closeWindow()}
      >
        <Glyph>
          <path d="m0.5 0.5 9 9m0-9-9 9" />
        </Glyph>
      </button>
    </div>
  );
}

// Caption glyphs: 10px with a 1px line, the size and weight of Windows' own, so they sit as
// thin as the system's next to the 1.75-stroke app icons.
function Glyph({ children }: { children: React.ReactNode }) {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}
