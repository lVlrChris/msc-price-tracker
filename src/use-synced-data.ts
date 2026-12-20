import { useEffect, useRef } from 'react';
import type { SyncKind } from '../shared/sync';

// Runs `reload` when documents of one of these kinds arrive from another device
// (electron/sync/sync.ts), so a page that's open shows them. During a first sync that's every few
// seconds.
export function useSyncedData(kinds: readonly SyncKind[], reload: () => void): void {
  // Always the newest function, without subscribing again on every render.
  const latest = useRef(reload);
  useEffect(() => {
    latest.current = reload;
  });
  const wanted = kinds.join();
  useEffect(
    () =>
      window.shellApi.onSyncedData((arrived) => {
        if (arrived.some((kind) => wanted.split(',').includes(kind))) latest.current();
      }),
    [wanted],
  );
}
