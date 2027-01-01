import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { listEnds } from './shop-scrollbar';

const FIXTURES = path.join(import.meta.dirname, '..', '..', 'test', 'fixtures', 'shops');
const { origin, shops } = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'expected.json'), 'utf8'));

describe('listEnds', () => {
  it.each([
    ['own-shop-open', { top: true, bottom: false }],
    ['clean-calbin', { top: true, bottom: false }], // a stream frame, its colours blurred
    ['cursor-touches-row-6', { top: false, bottom: true }],
    ['clean-shifted-1px', { top: false, bottom: true }],
    ['sold-out-and-empty-slot', { top: true, bottom: true }], // five rows: nothing to scroll
    ['tooltip-rows-2-5', { top: false, bottom: true }], // a tooltip over part of the track
    ['tooltip-sailor-hat', { top: false, bottom: false }], // the thumb is covered
  ])('tells which end of the list %s shows', (name, ends) => {
    const png = PNG.sync.read(fs.readFileSync(path.join(FIXTURES, `${name}.png`)));
    expect(listEnds(png, shops[name].origin ?? origin)).toEqual(ends);
  });
});
