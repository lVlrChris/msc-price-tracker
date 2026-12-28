import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearKeptFrames, keptFramesSize } from './kept-files.js';

// Always a temporary folder: these tests delete files.
let dir: string;
let captures: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'kept-files-'));
  captures = path.join(dir, 'captures');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(file: string, bytes = 10): string {
  const full = path.join(dir, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, 'x'.repeat(bytes));
  return full;
}

const STAMP = '2026-11-10T14-03-22-512Z';

describe('kept test frames', () => {
  it('counts nothing when nothing was ever kept', async () => {
    expect(await keptFramesSize(captures)).toBe(0);
    await clearKeptFrames(captures);
  });

  it('counts and deletes frames and their JSON, old names too, and their empty folders', async () => {
    write(`captures/session-1/${STAMP}-channel-list.png`, 100);
    write(`captures/session-1/${STAMP}-channel-list.json`, 20);
    write(`captures/session-12/${STAMP}.png`, 3);
    expect(await keptFramesSize(captures)).toBe(123);
    await clearKeptFrames(captures);
    expect(await keptFramesSize(captures)).toBe(0);
    expect(readdirSync(captures)).toEqual([]);
  });

  it('leaves everything else in the folder alone', async () => {
    const kept = write(`captures/session-1/${STAMP}-map.png`);
    const others = [
      `captures/session-1/notes.txt`,
      `captures/session-1/${STAMP}-mine.png`,
      `captures/session-1/deeper/${STAMP}-map.png`,
      `captures/frames/${STAMP}/001.png`,
      `captures/messages-${STAMP}/report.json`,
      `captures/${STAMP}-map.png`,
      `session-1/${STAMP}-map.png`,
    ].map((file) => write(file));
    expect(await keptFramesSize(captures)).toBe(10);
    await clearKeptFrames(captures);
    expect(existsSync(kept)).toBe(false);
    expect(others.filter((file) => !existsSync(file))).toEqual([]);
  });

  // A junction is the folder link Windows makes without administrator rights.
  it('never follows a link', async () => {
    const outside = write(`elsewhere/${STAMP}-map.png`);
    mkdirSync(captures);
    symlinkSync(path.join(dir, 'elsewhere'), path.join(captures, 'session-2'), 'junction');
    expect(await keptFramesSize(captures)).toBe(0);
    await clearKeptFrames(captures);
    expect(existsSync(outside)).toBe(true);
  });

  it('refuses when the captures folder is itself a link', async () => {
    const outside = write(`elsewhere/session-1/${STAMP}-map.png`);
    symlinkSync(path.join(dir, 'elsewhere'), captures, 'junction');
    await expect(keptFramesSize(captures)).rejects.toThrow('is a link');
    await expect(clearKeptFrames(captures)).rejects.toThrow('is a link');
    expect(existsSync(outside)).toBe(true);
  });
});
