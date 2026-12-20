import type { ParserOptions } from '@electric-sql/pglite';

// Values come back as they did from the node-postgres driver the app used before: bigints as
// strings (PGlite gives numbers, which lose digits past 2^53), and a date as local midnight.
// In a file of its own so that tests read a database the way the app does (db-worker.ts).
const INT8 = 20;
const INT8_ARRAY = 1016;
const DATE = 1082;
export const parsers: ParserOptions = {
  [INT8]: (value) => value,
  [INT8_ARRAY]: (value) => parseArray(value),
  [DATE]: (value) => {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  },
};

// A Postgres array as text, '{1,2,NULL}', into strings (bigint arrays only, so no quoting).
function parseArray(text: string): (string | null)[] {
  const inner = text.slice(1, -1);
  if (inner === '') return [];
  return inner.split(',').map((item) => (item === 'NULL' ? null : item));
}
