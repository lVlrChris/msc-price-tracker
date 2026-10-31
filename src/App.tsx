import { useState } from 'react'
import './App.css'
import { CapturePanel } from './CapturePanel'
import { DevPanel } from './DevPanel'
import { ScanIcon } from './icons'
import { LookupView } from './LookupView'
import { SessionsPanel } from './SessionsPanel'

type Tab = 'lookup' | 'sessions' | 'scanner'

const TABS: { tab: Tab; label: string }[] = [
  { tab: 'lookup', label: 'Lookup' },
  { tab: 'sessions', label: 'Sessions' },
  { tab: 'scanner', label: 'Scanner' },
]

function App() {
  const [tab, setTab] = useState<Tab>('lookup')

  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="wordmark">MapleStory Price Tracker</h1>
        <nav aria-label="Main">
          {TABS.map(({ tab: t, label }) => (
            <button key={t} className="tab" aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </nav>
        {/* Becomes "Scan" once the scan panel can start a scan from here. */}
        <button className="primary scan" onClick={() => setTab('scanner')}>
          <ScanIcon size={16} />
          Open scanner
        </button>
      </header>

      <main className="content">
        {tab === 'lookup' ? <LookupView onGoTo={setTab} /> : null}
        {tab === 'sessions' ? <SessionsPanel /> : null}

        {/* Always mounted, only hidden: switching tabs would otherwise unmount the scanner,
            and its cleanup stops a running scan. */}
        <div className="stack" hidden={tab !== 'scanner'}>
          <CapturePanel />
          <DevPanel />
        </div>
      </main>
    </div>
  )
}

export default App
