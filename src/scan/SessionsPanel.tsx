import { useCallback, useEffect, useState } from 'react';
import type { ScanSession, ScanSessionSummary } from '../../shared/types';
import { SkeletonRows } from '../ui/Skeleton';
import { useSyncedData } from '../use-synced-data';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function duration(session: ScanSession): string {
  if (!session.endedAt) return 'scanning now';
  const minutes = Math.round((session.endedAt.getTime() - session.startedAt.getTime()) / 60_000);
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

// History of scans. A session opens when you start scanning and closes when you stop.
export function SessionsPanel() {
  const [sessions, setSessions] = useState<ScanSessionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    window.shellApi
      .listSessions()
      .then(setSessions)
      .catch((err) => setError(errorText(err)));
  }, []);
  useEffect(load, [load]);
  useSyncedData(['visit'], load); // a visit brings its scan

  return (
    <section className="panel">
      <h2>Scan history</h2>
      <p className="muted-text small">
        Every scan is one session: it starts when the scan panel opens and ends when you press End.
      </p>
      {error ? <p className="error">{error}</p> : null}
      {sessions === null ? (
        error ? null : (
          <SkeletonRows count={4} icon={false} label="Loading scan history" />
        )
      ) : sessions.length === 0 ? (
        <p>No scans yet. Press Scan at the top to start one.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Started</th>
              <th>Duration</th>
              <th className="num-col">Shops</th>
              <th className="num-col">Rows saved</th>
              <th className="num-col">Sold</th>
              <th>Window</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => (
              <tr key={session.id}>
                <td>{session.startedAt.toLocaleString()}</td>
                <td>{duration(session)}</td>
                <td className="num num-col">{session.shops}</td>
                <td className="num num-col">{session.rows}</td>
                <td className="num num-col">{session.sold}</td>
                <td>{session.sourceWindow ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
