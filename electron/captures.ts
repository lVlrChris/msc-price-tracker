import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { KeepCaptureInput } from '../shared/types.js';

// Shop captures kept for test fixtures (Settings → Keep captures): each one a PNG of the
// shop as the scan saw it, and a JSON file with what OCR read from it, to check by hand.
// Laid out per scan session: captures/session-12/2026-11-01T14-03-22-512Z.png

export function capturesFolder(): string {
  return path.join(app.getPath('userData'), 'captures');
}

export function isKeepCaptureInput(value: unknown): value is KeepCaptureInput {
  if (typeof value !== 'object' || value === null) return false;
  const input = value as Record<string, unknown>;
  const origin = input.layoutOrigin as Record<string, unknown> | null;
  return (
    Number.isInteger(input.sessionId) &&
    input.capturedAt instanceof Date &&
    typeof input.shopImage === 'string' &&
    input.shopImage.startsWith('data:image/png;base64,') &&
    typeof origin === 'object' && origin !== null &&
    Number.isInteger(origin.x) && Number.isInteger(origin.y) &&
    typeof input.reading === 'object' && input.reading !== null
  );
}

export async function keepCapture(input: KeepCaptureInput): Promise<void> {
  // The file names come from numbers and a date only, never from the renderer's text.
  const folder = path.join(capturesFolder(), `session-${input.sessionId}`);
  const name = input.capturedAt.toISOString().replace(/[:.]/g, '-');
  await fs.mkdir(folder, { recursive: true });
  const png = Buffer.from(input.shopImage.slice('data:image/png;base64,'.length), 'base64');
  await fs.writeFile(path.join(folder, `${name}.png`), png);
  // The same shape as test/fixtures/shops/expected.json, so a checked capture can join it.
  const { title, seller, coveredSlots, tooltip, rows } = input.reading;
  const expected = {
    origin: input.layoutOrigin,
    title,
    seller,
    coveredSlots,
    tooltip,
    rows: rows.map(({ slot, name, bundle, price, soldOut, confidence }) => ({ slot, name, bundle, price, soldOut, confidence })),
  };
  await fs.writeFile(path.join(folder, `${name}.json`), JSON.stringify(expected, null, 2));
}
