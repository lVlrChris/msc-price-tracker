import { normalize } from './name-matching.js';

// Which of several items a tooltip's title names. Pure, so it's unit-tested.
//
// Items with the same icon can only be told apart by a slot's tooltip. Reading that title is
// messy: the cursor sits on its first letter and leaves noise there, and what's under the
// see-through box can add more at the end. But it only has to be told from the handful of names
// sharing the icon, not from every item.

// A clear answer: edits allowed per characters of the name, and how far ahead of the next name
// it has to be. A close call is no answer, because a wrong item is worse than none.
const CHARS_PER_EDIT = 5;
const MIN_LEAD = 2;

// How many edits it takes to find `name` somewhere inside `text`. Noise before and after it
// costs nothing, because a match may start and end anywhere in the text.
export function editsToFind(name: string, text: string): number {
  let previous: number[] = new Array<number>(text.length + 1).fill(0);
  for (let i = 1; i <= name.length; i++) {
    const row = [i];
    for (let j = 1; j <= text.length; j++) {
      const swap = previous[j - 1] + (name[i - 1] === text[j - 1] ? 0 : 1);
      row.push(Math.min(swap, previous[j] + 1, row[j - 1] + 1));
    }
    previous = row;
  }
  return Math.min(...previous);
}

// The one name the title clearly is, or null.
export function nameInTitle(title: string, names: string[]): string | null {
  const text = normalize(title);
  if (text === '') return null;
  const ranked = [...new Set(names)]
    .map((name) => ({ name, edits: editsToFind(normalize(name), text) }))
    .sort((a, b) => a.edits - b.edits);
  const [best, next] = ranked;
  if (!best) return null;
  if (best.edits > Math.floor(best.name.length / CHARS_PER_EDIT)) return null;
  return !next || next.edits - best.edits >= MIN_LEAD ? best.name : null;
}
