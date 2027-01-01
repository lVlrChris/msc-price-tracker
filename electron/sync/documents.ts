import type { SyncDocument, SyncKind } from '../../shared/sync.js';
import type { Sql } from '../db/db.js';
import {
  craftPlan,
  inventoryTab,
  priceFix,
  recipeId,
  shopListLine,
  trainingSession,
  visit,
  watch,
  type BodyOf,
  type References,
} from './bodies.js';
import { withoutSync, type Pending } from './tracking.js';

// Writes this device's data as documents for the other devices, and saves theirs.

const BODIES: { [Kind in SyncKind]: BodyOf<BodyIn<Kind>> } = {
  'shop-list': shopListLine,
  'inventory-tab': inventoryTab,
  watchlist: watch,
  'craft-plan': craftPlan,
  visit,
  'price-fix': priceFix,
  training: trainingSession,
};
type BodyIn<Kind extends SyncKind> = NonNullable<Extract<SyncDocument, { kind: Kind }>['body']>;

// Any kind's functions. TypeScript can't see that a document's kind and its body always go
// together here, so this is the one place that says so.
function bodyOf(kind: SyncKind): BodyOf<unknown> {
  return BODIES[kind] as BodyOf<unknown>;
}

// A change noted on this device as the document to send, as it is now. Read it in the transaction
// that listed the change, or it may have changed since.
export async function readDocument(
  sql: Sql,
  { kind, key, changedAt, deleted }: Pending,
): Promise<SyncDocument> {
  const body = deleted ? null : await bodyOf(kind).read(sql, key);
  return { kind, key, format: 1, changedAt, body } as SyncDocument;
}

export type Applied =
  | { kind: 'applied' }
  // This device has the same change, or a later one.
  | { kind: 'older' }
  // It points at items, maps or recipes that aren't in this device's lists. Nothing was saved:
  // without them it would be saved with holes, and go back to the other devices that way.
  | { kind: 'missing'; references: References };

// Saves a document from another device, if it's newer than what's here. Run it in a transaction,
// so half a visit is never kept.
export async function applyDocument(tx: Sql, document: SyncDocument): Promise<Applied> {
  const { kind, key, changedAt, body } = document;
  const known = await tx.query<{ changed_at: Date }>(
    'SELECT changed_at FROM sync_documents WHERE kind = $1 AND key = $2',
    [kind, key],
  );
  if (known.rows.length > 0 && known.rows[0].changed_at >= new Date(changedAt)) {
    return { kind: 'older' };
  }

  const bodies = bodyOf(kind);
  if (body !== null) {
    const missing = await notHere(tx, bodies.references(key, body));
    if (Object.values(missing).some((list) => list.length > 0)) {
      return { kind: 'missing', references: missing };
    }
  }

  await withoutSync(tx, async () => {
    if (body === null) await bodies.remove(tx, key);
    else await bodies.write(tx, key, body);
  });
  await tx.query(
    `INSERT INTO sync_documents (kind, key, changed_at, deleted, sent)
     VALUES ($1, $2, $3, $4, true)
     ON CONFLICT (kind, key) DO UPDATE
       SET changed_at = excluded.changed_at, deleted = excluded.deleted, sent = true`,
    [kind, key, changedAt, body === null],
  );
  return { kind: 'applied' };
}

// Which of these items, maps and recipes this device doesn't know.
async function notHere(sql: Sql, { items, maps, recipes }: References): Promise<References> {
  const { rows } = await sql.query<{ list: 'items' | 'maps'; id: number }>(
    `SELECT DISTINCT 'items' AS list, wanted.id FROM unnest($1::int[]) AS wanted(id)
      WHERE NOT EXISTS (SELECT 1 FROM items WHERE items.id = wanted.id)
     UNION ALL
     SELECT DISTINCT 'maps', wanted.id FROM unnest($2::int[]) AS wanted(id)
      WHERE NOT EXISTS (SELECT 1 FROM maps WHERE maps.id = wanted.id)`,
    [items, maps],
  );
  const of = (list: string) => rows.filter((row) => row.list === list).map((row) => row.id);
  const unknown = [];
  for (const recipe of recipes) {
    if ((await recipeId(sql, recipe)) === null) unknown.push(recipe);
  }
  return { items: of('items'), maps: of('maps'), recipes: unknown };
}
