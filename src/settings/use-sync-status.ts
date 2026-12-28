import { useEffect, useState } from 'react';
import type { SyncStatus } from '../../shared/types';

// How sync is going, live; null until the first answer. Settings listens once and hands it to
// both its menu and the Sync page.
export function useSyncStatus(): SyncStatus | null {
  const [status, setStatus] = useState<SyncStatus | null>(null);

  useEffect(() => {
    let current = true;
    let heard = false; // a change that arrives before the first answer is newer than it
    const stop = window.shellApi.onSyncStatus((next) => {
      heard = true;
      setStatus(next);
    });
    window.shellApi
      .getSyncStatus()
      .then((first) => {
        if (current && !heard) setStatus(first);
      })
      .catch(() => {}); // the page keeps its placeholder
    return () => {
      current = false;
      stop();
    };
  }, []);

  return status;
}
