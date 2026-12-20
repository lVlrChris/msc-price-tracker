import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Sql } from './db.js';
import { parsers } from './parsers.js';

// For tests: an empty database in memory with the app's own tables, made by its migrations, and
// values read the way the app reads them.
export type TestDatabase = Sql & {
  transaction<T>(work: (tx: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

const asSql = (pg: Pick<PGlite, 'query'>): Sql => ({
  async query<T>(text: string, params?: unknown[]) {
    const { rows, affectedRows } = await pg.query<T>(text, params);
    return { rows, rowCount: affectedRows ?? 0 };
  },
});

export async function makeTestDatabase(): Promise<TestDatabase> {
  const pg = new PGlite({ extensions: { pg_trgm }, parsers });
  await migrate(drizzle({ client: pg }), {
    migrationsFolder: path.join(import.meta.dirname, '../../drizzle'),
  });
  return {
    ...asSql(pg),
    transaction: (work) => pg.transaction((tx) => work(asSql(tx as unknown as PGlite))),
    close: () => pg.close(),
  };
}
