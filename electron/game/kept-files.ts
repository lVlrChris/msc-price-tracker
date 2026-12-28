import fs from 'node:fs/promises';
import path from 'node:path';
import { FRAME_MOMENTS } from './kept-frame.js';

// How much room the kept test frames take, and deleting them (Settings → Developer). Both only
// look at what keepFrame (captures.ts) writes: session-12/<time>-<moment>.png and .json. The same
// folder also holds what test scripts and you put there, and that's never counted or deleted.
// Links are never followed: what they point at isn't the app's.

const SESSION = /^session-\d+$/;
// The first frames the app kept had no moment in their name.
const FRAME = new RegExp(
  `^\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}-\\d{3}Z(-(${FRAME_MOMENTS.join('|')}))?\\.(png|json)$`,
);

const code = (error: unknown) => (error as NodeJS.ErrnoException | null)?.code;

// The kept files per session folder. A linked folder or file isn't a directory or file here.
async function keptFiles(folder: string): Promise<{ session: string; files: string[] }[]> {
  try {
    if (!(await fs.lstat(folder)).isDirectory()) throw new Error('The captures folder is a link.');
  } catch (error) {
    if (code(error) === 'ENOENT') return []; // nothing was ever kept
    throw error;
  }
  const sessions = (await fs.readdir(folder, { withFileTypes: true })).filter(
    (entry) => entry.isDirectory() && SESSION.test(entry.name),
  );
  return Promise.all(
    sessions.map(async ({ name }) => {
      const session = path.join(folder, name);
      const entries = await fs.readdir(session, { withFileTypes: true });
      const files = entries.filter((entry) => entry.isFile() && FRAME.test(entry.name));
      return { session, files: files.map((file) => path.join(session, file.name)) };
    }),
  );
}

// In bytes.
export async function keptFramesSize(folder: string): Promise<number> {
  const files = (await keptFiles(folder)).flatMap((kept) => kept.files);
  const sizes = await Promise.all(files.map(async (file) => (await fs.lstat(file)).size));
  return sizes.reduce((sum, size) => sum + size, 0);
}

export async function clearKeptFrames(folder: string): Promise<void> {
  let failed = 0;
  for (const { session, files } of await keptFiles(folder)) {
    const results = await Promise.allSettled(files.map((file) => fs.unlink(file)));
    failed += results.filter(
      (result) => result.status === 'rejected' && code(result.reason) !== 'ENOENT',
    ).length;
    // Only when it's empty now: rmdir refuses a folder with anything left in it.
    await fs.rmdir(session).catch(() => {});
  }
  if (failed > 0) {
    throw new Error(
      `${failed === 1 ? "1 file couldn't" : `${failed} files couldn't`} be deleted. Close any program that has them open and try again.`,
    );
  }
}
