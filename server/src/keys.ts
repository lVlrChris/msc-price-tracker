import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

// Keys and codes. The service stores only hashes: fingerprints that can be checked, but not turned
// back. So a copy of its database lets nobody in.

export const hash = (text: string): string => createHash('sha256').update(text).digest('base64url');

// 256 random bits: nothing to guess, so a plain hash is enough (slow password hashes are for
// secrets people make up).
export const newKey = (): string => randomBytes(32).toString('base64url');

// To read from one screen and type on another: no 0 and O, or 1, I and L. 31^8 is about 850 billion
// codes, and only a few can be tried (attempts.ts).
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function newPairCode(): string {
  const letters = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

// As typed: lower case, spaces and a missing dash are all fine.
export const readPairCode = (typed: string): string => typed.toUpperCase().replace(/[\s-]/g, '');

// Compares without giving away, by how long it takes, how much of a guess was right.
export const same = (a: string, b: string): boolean =>
  timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
