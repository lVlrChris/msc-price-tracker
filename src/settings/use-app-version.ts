import { useEffect, useState } from 'react';
import type { ShellInfo, UpdateCheck } from '../../shared/types';

// Before the first click, and while a click's check is under way; after it, what it found.
export type UpdateStatus = { kind: 'idle' } | { kind: 'checking' } | UpdateCheck;

export type AppVersion = {
  shellInfo: ShellInfo | null;
  update: UpdateStatus;
  check: () => void;
};

// The running version and whether a newer one waits, for Settings' menu and its About page.
export function useAppVersion(): AppVersion {
  const [shellInfo, setShellInfo] = useState<ShellInfo | null>(null);
  const [update, setUpdate] = useState<UpdateStatus>({ kind: 'idle' });

  useEffect(() => {
    window.shellApi
      .getShellInfo()
      .then(setShellInfo)
      .catch(() => {}); // the row keeps its placeholder
  }, []);

  // A version the timed check already downloaded, and one that finishes downloading while
  // Settings is open (after a click, or on its own).
  useEffect(() => {
    let current = true;
    void window.shellApi.getUpdateReady().then((version) => {
      if (current && version !== null) setUpdate({ kind: 'ready', version });
    });
    const stop = window.shellApi.onUpdateReady((version) => setUpdate({ kind: 'ready', version }));
    return () => {
      current = false;
      stop();
    };
  }, []);

  const check = () => {
    setUpdate({ kind: 'checking' });
    window.shellApi
      .checkForUpdate()
      .then(setUpdate)
      .catch(() => setUpdate({ kind: 'failed' }));
  };

  return { shellInfo, update, check };
}
