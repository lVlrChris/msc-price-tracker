import { describe, expect, it } from 'vitest';
import { hoverLine } from './hover-line';

describe('hoverLine', () => {
  it('names a good read, and is no miss', () => {
    expect(hoverLine({ kind: 'item', itemId: 1072, name: 'Brown Jack Boots' })).toEqual({
      text: 'Tooltip: Brown Jack Boots',
      miss: false,
    });
  });

  it('is no miss without a tooltip or a window', () => {
    expect(hoverLine({ kind: 'none' }).miss).toBe(false);
    expect(hoverLine({ kind: 'no-window' }).miss).toBe(false);
  });

  it('says why a tooltip seen was not told', () => {
    expect(hoverLine({ kind: 'unplaced' })).toEqual({
      text: 'Tooltip seen, but not which slot',
      miss: true,
    });
    expect(hoverLine({ kind: 'unread' }).miss).toBe(true);
    expect(hoverLine({ kind: 'no-match', title: 'Brwn Jack Boot' }).text).toBe(
      'Read “Brwn Jack Boot”, but can\'t tell which item',
    );
    expect(hoverLine({ kind: 'no-match', title: '' }).text).toBe(
      "Couldn't read the tooltip's name",
    );
  });
});
