import { describe, expect, it } from 'vitest';
import { toTheme } from './theme';

describe('toTheme', () => {
  it.each(['ellinia', 'perion'])('keeps %s', (theme) => {
    expect(toTheme(theme)).toBe(theme);
  });

  it.each([null, '', 'meso-drops'])('falls back to the default for %s', (value) => {
    expect(toTheme(value)).toBe('ellinia');
  });
});
