import { describe, expect, it } from 'vitest';
import { AnswerReader, HEADER_SIZE, type HelperAnswer } from './capture-helper.js';

// An answer as the helper writes it.
function encode(
  id: number,
  status: number,
  width: number,
  height: number,
  value: number,
  payload: Buffer,
) {
  const header = Buffer.alloc(HEADER_SIZE);
  [id, status, width, height, value, payload.length].forEach((n, i) =>
    header.writeUInt32LE(n, i * 4),
  );
  return Buffer.concat([header, payload]);
}

function read(...chunks: Buffer[]): HelperAnswer[] {
  const answers: HelperAnswer[] = [];
  const reader = new AnswerReader((answer) => answers.push(answer));
  for (const chunk of chunks) reader.push(chunk);
  return answers;
}

describe('AnswerReader', () => {
  const pixels = Buffer.from([1, 2, 3, 255, 4, 5, 6, 255]);
  const grab = encode(7, 0, 2, 1, 15, pixels);

  it('reads an answer that comes in one piece', () => {
    expect(read(grab)).toEqual([
      { id: 7, ok: true, width: 2, height: 1, value: 15, payload: pixels },
    ]);
  });

  it('reads an answer that comes a byte at a time', () => {
    const bytes = [...grab].map((byte) => Buffer.from([byte]));
    expect(read(...bytes)).toEqual(read(grab));
  });

  it('reads several answers that come in one piece', () => {
    const ready = encode(0, 0, 0, 0, 0, Buffer.alloc(0));
    const answers = read(Buffer.concat([ready, grab, encode(8, 0, 0, 0, 1, Buffer.alloc(0))]));
    expect(answers.map((a) => [a.id, a.value])).toEqual([
      [0, 0],
      [7, 15],
      [8, 1],
    ]);
  });

  it('splits across a header and a payload boundary', () => {
    const both = Buffer.concat([
      grab,
      encode(9, 1, 0, 0, 0, Buffer.from('The capture isn’t open.')),
    ]);
    const answers = read(both.subarray(0, 30), both.subarray(30, 40), both.subarray(40));
    expect(answers[1]).toMatchObject({ id: 9, ok: false });
    expect(answers[1].payload.toString('utf8')).toBe('The capture isn’t open.');
  });

  it('refuses a header that claims an impossible size', () => {
    const header = Buffer.alloc(HEADER_SIZE);
    header.writeUInt32LE(0xffffffff, 20);
    expect(() => read(header)).toThrow(/bytes at once/);
  });
});
