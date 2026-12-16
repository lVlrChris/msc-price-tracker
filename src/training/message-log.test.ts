import { describe, expect, it } from 'vitest';
import { createMessageLog } from './message-log';
import type { MessageLine } from './message-reading';

const line = (row: number, text: string, opacity: number): MessageLine => ({
  text,
  row,
  opacity,
  kind: 'exp',
  amount: 6,
  name: null,
  itemId: null,
  tab: null,
  listed: true,
  sure: true,
});
const texts = (lines: MessageLine[]) => lines.map((l) => l.text);

describe('createMessageLog', () => {
  it('reports a line once, however long it stays', () => {
    const log = createMessageLog();
    expect(texts(log.add([line(0, 'A', 1)], 0))).toEqual(['A']);
    expect(log.add([line(0, 'A', 0.8)], 200)).toEqual([]);
    expect(log.add([line(0, 'A', 0.5)], 400)).toEqual([]);
  });

  it('reports the same words again when they came twice', () => {
    const log = createMessageLog();
    log.add([line(0, 'A', 1)], 0);
    expect(texts(log.add([line(0, 'A', 1), line(1, 'A', 0.9)], 200))).toEqual(['A']);
  });

  it('knows a new line from an old one with the same words by its brightness', () => {
    const log = createMessageLog();
    log.add([line(0, 'A', 0.3)], 0);
    // The old one is too faded to read by now.
    expect(texts(log.add([line(0, 'A', 1)], 200))).toEqual(['A']);
  });

  it('reports several at once, oldest first', () => {
    const log = createMessageLog();
    log.add([line(0, 'A', 1)], 0);
    const now = [line(0, 'C', 1), line(1, 'B', 1), line(2, 'A', 0.9)];
    expect(texts(log.add(now, 200))).toEqual(['B', 'C']);
  });

  it('reports a line that could not be read at first, once it can', () => {
    const log = createMessageLog();
    log.add([line(0, 'A', 1)], 0);
    expect(log.add([line(1, 'A', 0.9)], 200)).toEqual([]); // something came in below it
    expect(texts(log.add([line(0, 'B', 0.9), line(1, 'A', 0.8)], 400))).toEqual(['B']);
  });

  it('does not report a line again after missing it for a look', () => {
    const log = createMessageLog();
    log.add([line(0, 'B', 1), line(1, 'A', 0.9)], 0);
    expect(log.add([line(1, 'A', 0.8)], 200)).toEqual([]);
    expect(log.add([line(0, 'B', 0.8), line(1, 'A', 0.7)], 400)).toEqual([]);
  });

  it('counts the same kill again and again, going by how all lines fade together', () => {
    const log = createMessageLog();
    const stack = (...opacities: number[]) =>
      opacities.flatMap((opacity, i) => [
        line(2 * i, '+4', opacity),
        line(2 * i + 1, '+12', opacity),
      ]);
    expect(log.add(stack(1, 0.8, 0.6), 0)).toHaveLength(6);
    expect(log.add(stack(0.9, 0.7, 0.5), 200)).toHaveLength(0);
    expect(texts(log.add(stack(1, 0.8, 0.6), 400))).toEqual(['+12', '+4']);
    expect(texts(log.add(stack(1, 1, 0.9), 600))).toEqual(['+12', '+4', '+12', '+4']);
  });

  it('starts over after a quiet spell', () => {
    const log = createMessageLog();
    log.add([line(0, 'A', 0.5)], 0);
    expect(texts(log.add([line(0, 'A', 0.5)], 60_000))).toEqual(['A']);
  });
});
