import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { KeptFrame, RgbaImage } from '../../shared/types.js';
import { toNativeImage } from './rgba-image.js';

// Test data the scan collects (Settings → Collect test frames, src/game/frame-keeper.ts): now and
// then a whole frame of the game as the scan saw it, as a PNG, and a JSON file with why it was
// kept and what the scan read from it, to check by eye and crop into test/fixtures/. Kept
// outside the repo: a whole frame shows your character and mesos.
// Laid out per scan session: captures/session-12/2026-11-10T14-03-22-512Z-channel-list.png

export function capturesFolder(): string {
  return path.join(app.getPath('userData'), 'captures');
}

export async function keepFrame(image: RgbaImage, frame: KeptFrame): Promise<void> {
  // The file names come from numbers, a date and a checked moment only, never from free text.
  const folder = path.join(capturesFolder(), `session-${frame.sessionId}`);
  const name = `${frame.capturedAt.toISOString().replace(/[:.]/g, '-')}-${frame.moments[0]}`;
  await fs.mkdir(folder, { recursive: true });
  // Lossless, so the pixel code can be tested on exactly what the scan got.
  await fs.writeFile(path.join(folder, `${name}.png`), toNativeImage(image).toPNG());
  const { moments, capturedAt, readings } = frame;
  await fs.writeFile(
    path.join(folder, `${name}.json`),
    JSON.stringify({ moments, capturedAt, size: [image.width, image.height], readings }, null, 2),
  );
}
