import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

// Settings for the drizzle-kit command line tool (generate, migrate, pull, studio).
// The app itself doesn't read this file.
export default defineConfig({
  dialect: 'postgresql',
  schema: './electron/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL! },
});
