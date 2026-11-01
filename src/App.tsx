import { useEffect, useState } from 'react'
import { DevPanel } from './DevPanel'
import { ScanIcon } from './icons'
import { LookupView } from './LookupView'
import { findWindow, loadTemplate, loadWindowName } from './scan-settings'
import { ScanSetup, type SetupStep } from './ScanSetup'
import { SessionsPanel } from './SessionsPanel'

type Tab = 'lookup' | 'sessions'
type View = Tab | { setup: SetupStep }

const TABS: { tab: Tab; label: string }[] = [
  { tab: 'lookup', label: 'Lookup' },
  { tab: 'sessions', label: 'Sessions' },
]

function App() {
  const [view, setView] = useState<View>('lookup')
  // Bumped when a scan ends, so the Sessions list loads again and shows it.
  const [sessionsVersion, setSessionsVersion] = useState(0)

  // The scan panel closed: show its session, or setup when the panel ran into a problem.
  useEffect(
    () =>
      window.shellApi.onMainShow((next) => {
        if (next === 'sessions') {
          setView('sessions')
          setSessionsVersion((v) => v + 1)
        } else {
          setView({ setup: next === 'setup-window' ? 'window' : 'calibrate' })
        }
      }),
    [],
  )

  // ▶ Scan goes straight to the panel when setup is done; otherwise setup asks for
  // only what's missing.
  // (If listing windows fails, the window step shows that error itself.)
  const scan = async () => {
    const windows = await window.shellApi.listWindows().catch(() => [])
    const gameOpen = findWindow(windows, loadWindowName()) !== null
    if (!gameOpen) setView({ setup: 'window' })
    else if (!loadTemplate()) setView({ setup: 'calibrate' })
    else await window.shellApi.openScanPanel()
  }

  const startFromSetup = async () => {
    setView('lookup')
    await window.shellApi.openScanPanel()
  }

  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="wordmark">MapleStory Price Tracker</h1>
        <nav aria-label="Main">
          {TABS.map(({ tab, label }) => (
            <button key={tab} className="tab" aria-current={view === tab ? 'page' : undefined} onClick={() => setView(tab)}>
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
        {view === 'lookup' ? <LookupView onScan={scan} /> : null}
        {view === 'sessions' ? (
          <div className="stack">
            <SessionsPanel key={sessionsVersion} />
            <details className="dev-details">
              <summary>Developer checks</summary>
              <DevPanel />
            </details>
          </div>
        ) : null}
        {typeof view === 'object' ? (
          <ScanSetup key={view.setup} step={view.setup} onCancel={() => setView('lookup')} onStart={startFromSetup} />
        ) : null}
      </main>
    </div>
  )
}

export default App
