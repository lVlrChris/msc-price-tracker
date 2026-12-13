import { describe, expect, it } from 'vitest';
import { fitReferences, labelEnd, placeReferences } from './chart-references';

describe('fitReferences', () => {
  it('takes in a reference inside the prices without changing anything', () => {
    expect(fitReferences(3_800, 5_200, [{ kind: 'target', value: 4_000 }])).toEqual({
      low: 3_800,
      high: 5_200,
    });
  });

  it('stretches the axis to a reference close by', () => {
    expect(fitReferences(3_800, 5_200, [{ kind: 'target', value: 3_300 }])).toEqual({
      low: 3_300,
      high: 5_200,
    });
  });

  it('leaves out a reference that would squash the prices', () => {
    // An equip at 1.35m and an NPC that pays 5k: the prices would get a sliver of the chart.
    expect(fitReferences(1_200_000, 1_600_000, [{ kind: 'npc', value: 5_000 }])).toEqual({
      low: 1_200_000,
      high: 1_600_000,
    });
  });

  it('lets your target stretch the axis further than what an NPC pays', () => {
    // 1.56 times the span: the target fits, what an NPC pays wouldn't.
    expect(fitReferences(900, 1_150, [{ kind: 'target', value: 760 }])).toEqual({
      low: 760,
      high: 1_150,
    });
    expect(fitReferences(900, 1_150, [{ kind: 'npc', value: 760 }])).toEqual({
      low: 900,
      high: 1_150,
    });
  });

  // From a real chart: Iron Ore at 299 to 666, and an NPC that pays 20.
  it('leaves out a reference that would take a third of the chart', () => {
    expect(fitReferences(299, 666, [{ kind: 'npc', value: 20 }])).toEqual({ low: 299, high: 666 });
  });

  it('measures every reference against the prices alone, not against each other', () => {
    // Each would fit by itself, one below and one above; together they'd stretch the span
    // 1.85 times, so the second stays out.
    const refs = [
      { kind: 'target' as const, value: 3_600 },
      { kind: 'npc' as const, value: 5_450 },
    ];
    expect(fitReferences(4_000, 5_000, refs)).toEqual({ low: 3_600, high: 5_000 });
  });
});

describe('placeReferences', () => {
  // A plot from y = 12 (at 1,000) to y = 156 (at 0).
  const y = (v: number) => 156 - (v / 1_000) * 144;
  const place = (refs: Parameters<typeof placeReferences>[0]) =>
    placeReferences(refs, 0, 1_000, y, 12, 156);

  it('puts a label just above its line', () => {
    expect(place([{ kind: 'npc', value: 500 }])).toEqual([
      { kind: 'npc', value: 500, on: true, lineY: 84, labelY: 80 },
    ]);
  });

  it('puts the target at the right end and what an NPC pays at the left', () => {
    expect(labelEnd('target')).toBe('right');
    expect(labelEnd('npc')).toBe('left');
  });

  it('moves a label under its line when the line above would run through it', () => {
    // The lines are 14px apart: room for neither label to sit between them.
    const [, npc] = place([
      { kind: 'target', value: 500 },
      { kind: 'npc', value: 403 },
    ]);
    expect(npc.labelY).toBeGreaterThan(y(403));
  });

  it('lets labels at opposite ends share a height', () => {
    // The target's line at the bottom, its label at the right; what an NPC pays is off the
    // bottom, its label at the left: the two sit side by side.
    const [target, npc] = place([
      { kind: 'target', value: 0 },
      { kind: 'npc', value: -5 },
    ]);
    expect(target).toMatchObject({ kind: 'target', on: true, labelY: 152 });
    expect(npc).toMatchObject({ kind: 'npc', on: false, side: 'below', labelY: 152 });
  });

  // From a real chart: Iron Ore with a target of 350 and an NPC paying 20, both near the bottom.
  it('keeps a label out of the day labels when its line is at the bottom', () => {
    const [target, npc] = place([
      { kind: 'target', value: 60 },
      { kind: 'npc', value: 5 },
    ]);
    expect(target).toMatchObject({ kind: 'target', on: true });
    expect(npc.labelY).toBeLessThanOrEqual(156);
    // Clear of the target's line, which would otherwise run through its letters.
    const targetLine = (target as { lineY: number }).lineY;
    expect(targetLine < npc.labelY - 11 || targetLine > npc.labelY + 3).toBe(true);
  });

  it('puts a label under a line at the very top', () => {
    const [ref] = place([{ kind: 'target', value: 1_000 }]);
    expect(ref.labelY).toBeGreaterThan(12);
  });

  it('pins references off the chart to the edge they are past', () => {
    expect(place([{ kind: 'npc', value: -5 }])).toEqual([
      { kind: 'npc', value: -5, on: false, side: 'below', labelY: 152 },
    ]);
    expect(place([{ kind: 'target', value: 2_000 }])[0]).toMatchObject({
      on: false,
      side: 'above',
    });
  });

  it('puts two labels off the same edge at its two ends', () => {
    const placed = place([
      { kind: 'npc', value: -10 },
      { kind: 'target', value: -5 },
    ]);
    expect(placed.map((p) => [p.kind, p.labelY])).toEqual([
      ['npc', 152],
      ['target', 152],
    ]);
  });
});
