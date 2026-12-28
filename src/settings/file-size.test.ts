import { expect, it } from 'vitest';
import { fileSize } from './file-size';

it.each([
  [0, '0 MB'],
  [500, 'under 0.1 MB'],
  [1.5 * 1024 ** 2, '1.5 MB'],
  [250.4 * 1024 ** 2, '250 MB'],
  [1.9 * 1024 ** 3, '1.9 GB'],
])('%d bytes is %s', (bytes, text) => {
  expect(fileSize(bytes)).toBe(text);
});
