import { useEffect, useState } from 'react'
import type { ScanSession } from '../shared/types'


function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function SessionsPanel() {
  const [sessions, setSessions] = useState<ScanSession[]>([])
  const [sourceWindow, setSourceWindow] = useState('')
  const [error, setError] = useState<string | null>(null)

  const refresh = async () => {
    try {
      setSessions(await window.shellApi.listSessions())
      setError(null)
    } catch (err) {
      setError(errorText(err))
    }
  }

  useEffect(() => {
    window.shellApi
      .listSessions()
      .then(setSessions)
      .catch((err) => setError(errorText(err)))
  }, [])

  const start = async () => {
    try {
      await window.shellApi.startSession(sourceWindow.trim() || null)
      setSourceWindow('')
      await refresh()
    } catch (err) {
      setError(errorText(err))
    }
  }

  async function endSession(id: number) {
    try {
      await window.shellApi.endSession(id)
      await refresh()
    } catch (err) {
      setError(errorText(err))
      console.error(err)
    }
  }

  return (
    <section className="panel">
      <h2>Scan sessions</h2>
      <div className="row">
        <input
          value={sourceWindow}
          onChange={(e) => setSourceWindow(e.target.value)}
          placeholder="Source window (e.g. MapleStory)"
        />
        <button onClick={start}>Start session</button>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {sessions.length === 0 ? (
        <p>No sessions yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Source window</th>
              <th>Started</th>
              <th>Ended</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => (
              <tr key={session.id}>
                <td>{session.id}</td>
                <td>{session.sourceWindow ?? '-'}</td>
                <td>{session.startedAt.toLocaleString()}</td>
                <td>
                  {session.endedAt ? session.endedAt.toLocaleString() : 'running'}
                  {session.endedAt === null && <button onClick={() => endSession(session.id)}>End</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
