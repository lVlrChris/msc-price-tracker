// What db.ts and the database worker (db-worker.ts) send each other. Every request gets one
// response with the same id.

export type DbRequest = { id: number } & (
  | {
      kind: 'query';
      tx: number | null; // inside this open transaction, or null for none
      text: string;
      params: unknown[];
      rowMode: 'object' | 'array';
      raw: number[]; // type ids to return as the raw text (Drizzle reads those itself)
    }
  | { kind: 'exec'; tx: number | null; text: string }
  | { kind: 'begin' } // answers with the new transaction's number, once it holds the database
  | { kind: 'end'; tx: number; commit: boolean }
  | { kind: 'close' }
);

// A Postgres error's message and the fields worth keeping (code, detail, constraint…).
export type DbErrorInfo = { message: string } & Record<string, string>;

export type DbResponse =
  { id: number; ok: true; value: unknown } | { id: number; ok: false; error: DbErrorInfo };

export type DbRows = { rows: unknown[]; affectedRows: number };
