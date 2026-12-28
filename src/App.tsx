import { useCallback, useEffect, useState } from 'react';
import type { ItemRef } from '../shared/types';
import { sendGameFocus } from './game/game-focus';
// The app icon's 16-24px drawing: the big one's detail blurs at the mark's 24px.
import appMark from '../build/icon-small.svg';
import { ScanIcon } from './ui/icons';
import { PricesView } from './prices/PricesView';
import { CraftingView } from './crafting/CraftingView';
import { InventoryView } from './inventory/InventoryView';
import { usePlace, type Tab, type View } from './navigation';
import { findWindow, loadTemplate, loadWindowName } from './game/scan-settings';
import { ScanSetup, type SetupPurpose } from './game/ScanSetup';
import { SessionsPanel } from './scan/SessionsPanel';
import { NewYearFireworks } from './season/NewYearFireworks';
import { SettingsView } from './settings/SettingsView';
import { WatchlistView } from './watchlist/WatchlistView';
import { UpdateButton } from './ui/UpdateButton';
import { WindowControls } from './ui/WindowControls';

const TABS: { tab: Tab; label: string }[] = [
  { tab: 'prices', label: 'Prices' },
  { tab: 'watchlist', label: 'Watchlist' },
  { tab: 'inventory', label: 'Inventory' },
  { tab: 'crafting', label: 'Crafting' },
  { tab: 'sessions', label: 'Sessions' },
  { tab: 'settings', label: 'Settings' },
];

function App() {
  const [{ view, opened }, go] = usePlace();
  // Bumped when a scan ends, so the Sessions list loads again and shows it.
  const [sessionsVersion, setSessionsVersion] = useState(0);

  const show = useCallback((next: View) => go((place) => ({ ...place, view: next })), [go]);

  // The scan panel closed: refresh Sessions, or show setup when the panel ran into a problem.
  useEffect(
    () =>
      window.shellApi.onMainShow((next) => {
        // After End, stay where you are; Sessions shows the new scan next time it opens.
        if (next === 'scan-ended') {
          setSessionsVersion((v) => v + 1);
        } else {
          show({ setup: next === 'setup-window' ? 'window' : 'calibrate', purpose: 'scan' });
        }
      }),
    [show],
  );

  // Shows an item in Prices: asked for by the scan panel, or a click in the Watchlist.
  const openItem = useCallback(
    (item: ItemRef) =>
      go((place) => ({
        view: 'prices',
        opened: { item, request: (place.opened?.request ?? 0) + 1 },
      })),
    [go],
  );

  useEffect(() => window.shellApi.onOpenItem(openItem), [openItem]);

  // The main process brings the scan panel up when you switch to the game; tell it the
  // settings at start, and again as setup opens and closes: setup is where a new game
  // window or calibration gets saved, and during it no scan may start by itself.
  const inSetup = typeof view === 'object';
  useEffect(() => sendGameFocus(inSetup), [inSetup]);

  // ▶ Game panel goes straight to the panel when setup is done; otherwise setup asks for
  // only what's missing.
  // (If listing windows fails, the window step shows that error itself.)
  const scan = async () => {
    const windows = await window.shellApi.listWindows().catch(() => []);
    const gameOpen = findWindow(windows, loadWindowName()) !== null;
    if (!gameOpen) show({ setup: 'window', purpose: 'scan' });
    else if (!loadTemplate()) show({ setup: 'calibrate', purpose: 'scan' });
    else await window.shellApi.openScanPanel();
  };

  // Setup finished: back to where it was opened from, and start the scan it was for.
  const setupDone = async (purpose: SetupPurpose) => {
    window.history.back();
    if (purpose === 'scan') await window.shellApi.openScanPanel();
  };

  // Setup opened from Settings still belongs to the Settings tab.
  const currentTab =
    typeof view === 'object' ? (view.purpose === 'settings' ? 'settings' : null) : view;

  return (
    <div className="shell">
      <header className="topbar">
        <NewYearFireworks />
        <h1 className="wordmark">
          <img className="wordmark-mark" src={appMark} alt="" width={24} height={24} />
          MapleStory Price Tracker
        </h1>
        <nav aria-label="Main">
          {TABS.map(({ tab, label }) => (
            <button
              key={tab}
              className="tab"
              aria-current={currentTab === tab ? 'page' : undefined}
              onClick={() => show(tab)}
            >
              {label}
            </button>
          ))}
        </nav>
        <UpdateButton />
        {/* During setup, its Save & start is the window's one gold action. It opens the game
            panel, which reads shops in the Free Market and follows training anywhere else. */}
        <button
          className={typeof view === 'object' ? 'scan' : 'primary scan'}
          onClick={scan}
          title="Shops in the Free Market, training anywhere else"
        >
          <ScanIcon size={16} />
          Game panel
        </button>
        <WindowControls />
      </header>

      <main className="content">
        {view === 'prices' ? (
          <PricesView key={opened?.request} initialItem={opened?.item ?? null} onScan={scan} />
        ) : null}
        {view === 'watchlist' ? (
          <WatchlistView onOpen={openItem} onGoToPrices={() => show('prices')} />
        ) : null}
        {view === 'inventory' ? <InventoryView onOpen={openItem} /> : null}
        {view === 'crafting' ? <CraftingView onOpen={openItem} /> : null}
        {view === 'sessions' ? <SessionsPanel key={sessionsVersion} /> : null}
        {view === 'settings' ? (
          <SettingsView onSetup={(step) => show({ setup: step, purpose: 'settings' })} />
        ) : null}
        {typeof view === 'object' ? (
          <ScanSetup
            key={`${view.purpose}-${view.setup}`}
            step={view.setup}
            purpose={view.purpose}
            onCancel={() => window.history.back()}
            onDone={() => setupDone(view.purpose)}
          />
        ) : null}
      </main>
    </div>
  );
}

export default App;
