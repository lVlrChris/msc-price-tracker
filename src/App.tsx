import { useEffect, useState } from 'react';
import type { ItemRef } from '../shared/types';
import { ScanIcon } from './icons';
import { LookupView } from './LookupView';
import { findWindow, loadTemplate, loadWindowName } from './scan-settings';
import { ScanSetup, type SetupPurpose, type SetupStep } from './ScanSetup';
import { SessionsPanel } from './SessionsPanel';
import { SettingsView } from './SettingsView';
import { WatchlistView } from './WatchlistView';

type Tab = 'lookup' | 'watchlist' | 'sessions' | 'settings';
type View = Tab | { setup: SetupStep; purpose: SetupPurpose };

const TABS: { tab: Tab; label: string }[] = [
  { tab: 'lookup', label: 'Lookup' },
  { tab: 'watchlist', label: 'Watchlist' },
  { tab: 'sessions', label: 'Sessions' },
  { tab: 'settings', label: 'Settings' },
];

function App() {
  const [view, setView] = useState<View>('lookup');
  // Bumped when a scan ends, so the Sessions list loads again and shows it.
  const [sessionsVersion, setSessionsVersion] = useState(0);
  // An item the scan panel asked to open. Each request gets a new number: as Lookup's
  // key, it starts Lookup over on that item, even when it's the item already shown.
  const [opened, setOpened] = useState<{ item: ItemRef; request: number } | null>(null);

  // The scan panel closed: refresh Sessions, or show setup when the panel ran into a problem.
  useEffect(
    () =>
      window.shellApi.onMainShow((next) => {
        // After End, stay where you are; Sessions shows the new scan next time it opens.
        if (next === 'scan-ended') {
          setSessionsVersion((v) => v + 1);
        } else {
          setView({ setup: next === 'setup-window' ? 'window' : 'calibrate', purpose: 'scan' });
        }
      }),
    [],
  );

  // Shows an item in Lookup: asked for by the scan panel, or a click in the Watchlist.
  const openItem = (item: ItemRef) => {
    setOpened((prev) => ({ item, request: (prev?.request ?? 0) + 1 }));
    setView('lookup');
  };

  useEffect(() => window.shellApi.onOpenItem(openItem), []);

  // ▶ Scan goes straight to the panel when setup is done; otherwise setup asks for
  // only what's missing.
  // (If listing windows fails, the window step shows that error itself.)
  const scan = async () => {
    const windows = await window.shellApi.listWindows().catch(() => []);
    const gameOpen = findWindow(windows, loadWindowName()) !== null;
    if (!gameOpen) setView({ setup: 'window', purpose: 'scan' });
    else if (!loadTemplate()) setView({ setup: 'calibrate', purpose: 'scan' });
    else await window.shellApi.openScanPanel();
  };

  // Setup finished: start the scan it was for, or go back to Settings.
  const setupDone = async (purpose: SetupPurpose) => {
    if (purpose === 'settings') {
      setView('settings');
      return;
    }
    setView('lookup');
    await window.shellApi.openScanPanel();
  };

  // Setup opened from Settings still belongs to the Settings tab.
  const currentTab =
    typeof view === 'object' ? (view.purpose === 'settings' ? 'settings' : null) : view;

  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="wordmark">MapleStory Price Tracker</h1>
        <nav aria-label="Main">
          {TABS.map(({ tab, label }) => (
            <button
              key={tab}
              className="tab"
              aria-current={currentTab === tab ? 'page' : undefined}
              onClick={() => setView(tab)}
            >
              {label}
            </button>
          ))}
        </nav>
        {/* During setup, its Save & start is the window's one gold action. */}
        <button className={typeof view === 'object' ? 'scan' : 'primary scan'} onClick={scan}>
          <ScanIcon size={16} />
          Scan
        </button>
      </header>

      <main className="content">
        {view === 'lookup' ? (
          <LookupView key={opened?.request} initialItem={opened?.item ?? null} onScan={scan} />
        ) : null}
        {view === 'watchlist' ? (
          <WatchlistView onOpen={openItem} onLookup={() => setView('lookup')} />
        ) : null}
        {view === 'sessions' ? <SessionsPanel key={sessionsVersion} /> : null}
        {view === 'settings' ? (
          <SettingsView onSetup={(step) => setView({ setup: step, purpose: 'settings' })} />
        ) : null}
        {typeof view === 'object' ? (
          <ScanSetup
            key={`${view.purpose}-${view.setup}`}
            step={view.setup}
            purpose={view.purpose}
            onCancel={() => setView(view.purpose === 'settings' ? 'settings' : 'lookup')}
            onDone={() => setupDone(view.purpose)}
          />
        ) : null}
      </main>
    </div>
  );
}

export default App;
