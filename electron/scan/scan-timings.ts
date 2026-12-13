import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { LookKind, LookTiming } from '../../shared/types.js';

// How long each look of a scan took (Settings → Measure scan speed, src/game/scan-timing.ts), one
// JSON line per look, a file per session: scan-timings/session-12.jsonl. `npm run timings`
// sums one up. Outside the repo, like kept frames.

export function timingsFolder(): string {
  return path.join(app.getPath('userData'), 'scan-timings');
}

const KINDS: LookKind[] = [
  'shop-read',
  'shop-same',
  'shop-unchanged',
  'own-shop',
  'no-shop',
  'glance',
  'fade',
  'frozen',
  'error',
];
const MAX_STEPS = 40;

const isMs = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value < 3_600_000;

function isTimes(value: unknown): value is Record<string, number> {
  if (typeof value !== 'object' || value === null) return false;
  const entries = Object.entries(value);
  return (
    entries.length <= MAX_STEPS &&
    entries.every(([name, ms]) => /^[a-z][a-z-]{0,30}$/i.test(name) && isMs(ms))
  );
}

export function isLookTiming(value: unknown): value is LookTiming {
  if (typeof value !== 'object' || value === null) return false;
  const look = value as Record<string, unknown>;
  return (
    Number.isInteger(look.at) &&
    KINDS.includes(look.kind as LookKind) &&
    isMs(look.frameAgeMs) &&
    (look.sinceLastGrabMs === null || isMs(look.sinceLastGrabMs)) &&
    isTimes(look.steps) &&
    (look.main === undefined || isTimes(look.main)) &&
    (look.shownMs === undefined || look.shownMs === null || isMs(look.shownMs))
  );
}

// Appends go one after another, so lines never interleave.
let writing: Promise<void> = Promise.resolve();
let folderMade = false;

export function recordLookTiming(sessionId: number, look: LookTiming): Promise<void> {
  const { at, kind, frameAgeMs, sinceLastGrabMs, steps, main, shownMs } = look; // only these
  const line = `${JSON.stringify({ at, kind, frameAgeMs, sinceLastGrabMs, steps, main, shownMs })}\n`;
  writing = writing
    .then(async () => {
      if (!folderMade) await fs.mkdir(timingsFolder(), { recursive: true });
      folderMade = true;
      await fs.appendFile(path.join(timingsFolder(), `session-${sessionId}.jsonl`), line);
    })
    .catch((err: unknown) => console.error('Writing a scan timing failed:', err));
  return writing;
}
