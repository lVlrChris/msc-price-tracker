import { useEffect, useState } from 'react';
import type { DbHealthResult, ShellInfo } from '../../shared/types';

// Developer checks from the first lessons: versions, database connection, uptime.
export function DevPanel() {
  const [shellInfo, setShellInfo] = useState<ShellInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dbHealth, setDbHealth] = useState<DbHealthResult | null>(null);
  const [dbChecking, setDbChecking] = useState(false);
  const [uptime, setUptime] = useState<number | null>(null);

  useEffect(() => {
    window.shellApi
      .getShellInfo()
      .then(setShellInfo)
      .catch((error) => setErrorMessage(error instanceof Error ? error.message : 'Unknown error'));
  }, []);

  const runDbCheck = async () => {
    setDbChecking(true);
    try {
      setDbHealth(await window.shellApi.checkDbHealth());
    } finally {
      setDbChecking(false);
    }
  };

  return (
    <section className="dev-checks" aria-labelledby="dev-checks-title">
      <h4 id="dev-checks-title">Checks</h4>
      {errorMessage ? <p className="error">Failed to read shell info: {errorMessage}</p> : null}
      {shellInfo ? (
        <p className="muted-text">
          Electron {shellInfo.electron} · Chrome {shellInfo.chrome} · Node {shellInfo.node} ·{' '}
          {shellInfo.platform}
        </p>
      ) : null}
      <div className="row">
        <button onClick={runDbCheck} disabled={dbChecking}>
          {dbChecking ? 'Checking...' : 'Check DB connection'}
        </button>
        <button onClick={async () => setUptime(await window.shellApi.getUptime())}>
          Get App Uptime
        </button>
      </div>
      {dbHealth ? (
        dbHealth.ok ? (
          <p className="success">Connected. Server time: {dbHealth.serverTime}</p>
        ) : (
          <p className="error">Failed to connect: {dbHealth.error}</p>
        )
      ) : null}
      {uptime !== null ? <p>App uptime: {uptime} seconds</p> : null}
    </section>
  );
}
