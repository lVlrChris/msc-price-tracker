import { describe, expect, it } from 'vitest';
import { escapeLike } from './lookup.js';

describe('escapeLike', () => {
  it('leaves normal item names alone', () => {
    expect(escapeLike('Steely Throwing-Knives')).toBe('Steely Throwing-Knives');
  });

  it('escapes the LIKE wildcards % and _', () => {
    expect(escapeLike('100%')).toBe('100\\%');
    expect(escapeLike('a_b')).toBe('a\\_b');
  });

  it('escapes the escape character itself', () => {
    expect(escapeLike('a\\b')).toBe('a\\\\b');
  });
});
