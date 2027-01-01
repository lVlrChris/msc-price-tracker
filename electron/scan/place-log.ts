import type { PlaceEvent } from '../../shared/types.js';
import type { Sql } from '../db/db.js';

// The place log: what the game panel saw about where you are, only ever added to. A shop scanned
// while the channel wasn't known is saved right away and waits. Once a channel is read, the shops of
// the same stretch get it: those you opened since the last moment you may have changed channel.

// A shop waits at most this long after you last saw it. A channel change the
// scan didn't see would give a shop the wrong channel, and that's likelier the longer it takes.
// In the scans until then, 9 in 10 of the shops that got a channel after them waited under 11 minutes.
export const MAX_WAIT_MINUTES = 15;

// Adds an event, in a transaction. Returns how many shops got their channel by it.
export async function logPlace(tx: Sql, event: PlaceEvent): Promise<number> {
  const map = event.kind === 'map' ? event : null;
  const channel = event.kind === 'channel' ? event.channel : null;
  await tx.query(
    'INSERT INTO place_log (at, kind, map_id, map_name_raw, channel) VALUES ($1, $2, $3, $4, $5)',
    [event.at, event.kind, map?.mapId ?? null, map?.mapNameRaw ?? null, channel],
  );
  if (channel === null) return 0;

  // Only the running scan's: visits of other devices arrive here too, and their scans have ended.
  const { rowCount } = await tx.query(
    `UPDATE shop_visits v SET channel = $1
       FROM scan_sessions s
      WHERE s.id = v.session_id AND s.ended_at IS NULL AND v.channel IS NULL
        AND v.started_at >= (SELECT at FROM place_log WHERE kind IN ('start', 'channel-unsure')
                              ORDER BY id DESC LIMIT 1)
        AND v.last_seen_at BETWEEN $2::timestamptz - make_interval(mins => $3) AND $2`,
    [channel, event.at, MAX_WAIT_MINUTES],
  );
  return rowCount;
}

// Checks an event sent by the game panel (place:log): untrusted until then.
export function isPlaceEvent(value: unknown): value is PlaceEvent {
  if (typeof value !== 'object' || value === null) return false;
  const event = value as Record<string, unknown>;
  if (!(event.at instanceof Date) || Number.isNaN(event.at.getTime())) return false;
  switch (event.kind) {
    case 'start':
    case 'channel-unsure':
      return true;
    case 'map':
      return (
        (event.mapId === null || Number.isInteger(event.mapId)) &&
        typeof event.mapNameRaw === 'string' &&
        event.mapNameRaw.length <= 200
      );
    case 'channel':
      return Number.isInteger(event.channel) && Math.abs(event.channel as number) < 1000;
    default:
      return false;
  }
}
