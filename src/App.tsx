import { useEffect, useState } from 'react';
import './App.css'
import type { DbHealthResult, ShellInfo } from '../shared/types'
import { SessionsPanel } from './SessionsPanel'
import { CapturePanel } from './CapturePanel'

function App() {
  const [shellInfo, setShellInfo] = useState<ShellInfo | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [dbHealth, setDbHealth] = useState<DbHealthResult | null>(null)
  const [dbChecking, setDbChecking] = useState(false)

  useEffect(() => {
    const load = async () => {
      try {
        const info = await window.shellApi.getShellInfo()
        setShellInfo(info)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error'
        setErrorMessage(message)
      }
    }

    load()
  }, [])

  const runDbCheck = async () => {
    setDbChecking(true)
    try {
      const result = await window.shellApi.checkDbHealth()
      setDbHealth(result)
    } finally {
      setDbChecking(false)
    }
  }

  const [uptime, setUptime] = useState<number | null>(null)

  return (
    <main className="app">
      <header className="panel">
        <h1>MapleStory Price Tracker</h1>
        <p>Learning mode: Electron shell + renderer handshake</p>
      </header>

      <section className="panel">
        <h2>What this proves</h2>
        <ul>
          <li>The Electron main process launches your React renderer.</li>
          <li>Preload exposes a safe bridge (<code>window.shellApi</code>).</li>
          <li>Renderer can call main process through IPC and display results.</li>
        </ul>
      </section>

      <section className="panel">
        <h2>Shell information</h2>
        {errorMessage ? (
          <p className="error">Failed to read shell info: {errorMessage}</p>
        ) : null}
        {!shellInfo ? (
          <p>Loading shell info...</p>
        ) : (
          <div className="grid">
            <div className="label">Electron</div>
            <div>{shellInfo.electron}</div>
            <div className="label">Chrome</div>
            <div>{shellInfo.chrome}</div>
            <div className="label">Node</div>
            <div>{shellInfo.node}</div>
            <div className="label">Platform</div>
            <div>{shellInfo.platform}</div>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>Database status</h2>
        <p>
          Checks that the main process can reach PostgreSQL using <code>DATABASE_URL</code>{' '}
          (set it in a local <code>.env</code> file, copied from <code>.env.example</code>).
        </p>
        <button onClick={runDbCheck} disabled={dbChecking}>
          {dbChecking ? 'Checking...' : 'Check DB connection'}
        </button>
        <button onClick={async () => {
          const uptime = await window.shellApi.getUptime()
          setUptime(uptime)
        }}>
          Get App Uptime
        </button>
        {dbHealth ? (
          dbHealth.ok ? (
            <p className="success">Connected. Server time: {dbHealth.serverTime}</p>
          ) : (
            <p className="error">Failed to connect: {dbHealth.error}</p>
          )
        ) : null}
        {uptime !== null ? (
          <p>App uptime: {uptime} seconds</p>
        ) : null}
      </section>

      <SessionsPanel />

      <CapturePanel />

      <section className="panel muted">
        <h2>Next step</h2>
        <p>
          Next we can design the scan session / price record schema and build a
          repository layer on top of this connection.
        </p>
      </section>
    </main>
  )
}

export default App
