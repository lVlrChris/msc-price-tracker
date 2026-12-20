import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { Store } from './store.ts';

// Starts the sync service. Settings come from the environment:
// - SETUP_CODE: what the first device needs to make a space. Required, 16 characters or more.
// - DATA_FILE: the database, /data/sync.db unless set.
// - PORT: 8080 unless set.

const { SETUP_CODE = '', DATA_FILE = '/data/sync.db', PORT = '8080' } = process.env;
if (SETUP_CODE.length < 16) {
  console.error('Set SETUP_CODE to 16 characters or more.');
  process.exit(1);
}

const store = new Store(DATA_FILE);
const server = serve(
  { fetch: createApp({ store, setupCode: SETUP_CODE }).fetch, port: Number(PORT) },
  ({ port }) => console.log(`Sync service listening on ${port}, server ${store.serverId()}`),
);

// Kubernetes sends SIGTERM to stop it: finish what's being answered, then close the file.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
  });
}
