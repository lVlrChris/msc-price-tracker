import path from 'node:path';
import { defineConfig } from 'drizzle-kit';

// Settings for the drizzle-kit command line tool (generate, migrate, pull, studio).
// The app itself doesn't read this file.
export default defineConfig({
  dialect: 'postgresql',
  driver: 'pglite',
  schema: './electron/db/schema.ts',
  out: './drizzle',
  // The dev app's database. Only `generate` runs without it. For studio and the others, close the
  // app first: only one process may open the folder at a time.
  dbCredentials: { url: path.join(process.env.APPDATA ?? '', 'ms-price-tracker', 'database') },
});
