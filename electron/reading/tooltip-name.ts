import { normalize } from '../catalog/name-matching.js';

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
// A name found letter for letter only has to beat the others at all: "Hat HP Scroll" and "Hat MP
// Scroll" are one letter apart, so they could never be 2 ahead of each other.
const EXACT_LEAD = 1;

// How many edits it takes to find `name` somewhere inside `text`. Noise before and after it
// costs nothing, because a match may end anywhere and start at any word. Starting inside a word
// costs an edit: a name is a word or more, and otherwise "Opal Ore" is nearly found in "Topaz
// Ore" ("opaz ore"), one wrong letter from the title's own name.
const startsWord = (text: string, at: number) => at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]);

export function editsToFind(name: string, text: string): number {
  let previous: number[] = Array.from({ length: text.length + 1 }, (_, at) =>
    startsWord(text, at) ? 0 : 1,
  );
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

// A name that holds another and is this much longer: a word more ("Topaz Ore" holds "Topaz").
const LONGER_BY = 3;

type Ranked = { name: string; edits: number };

const fits = ({ name, edits }: Ranked) => edits <= Math.floor(name.length / CHARS_PER_EDIT);

// The one name the title clearly is, or null.
export function nameInTitle(title: string, names: string[]): string | null {
  const text = normalize(title);
  if (text === '') return null;
  const ranked: Ranked[] = [...new Set(names)]
    .filter((name) => normalize(name) !== '')
    .map((name) => ({ name, edits: editsToFind(normalize(name), text) }))
    .sort((a, b) => a.edits - b.edits);
  const [best] = ranked;
  if (!best) return null;
  // Noise around a name costs nothing, so a name inside a longer one ("Topaz" in "Topaz Ore") is
  // found in the longer one's title as well, and with a misread letter ("Topaz Qre") it's even
  // closer. The longer name wins when it's at most one edit further: the title's extra letters
  // are its. A title of the short name would need the whole extra word as edits.
  const longer = ranked.find(
    (other) =>
      other !== best &&
      other.edits <= best.edits + 1 &&
      fits(other) &&
      normalize(other.name).length >= normalize(best.name).length + LONGER_BY &&
      normalize(other.name).includes(normalize(best.name)),
  );
  const pick = longer ?? best;
  if (!fits(pick)) return null;
  // Clearly ahead of every other name (`best` is accounted for when the longer one won).
  const rest = ranked.filter((other) => other !== pick && other !== best);
  const lead = pick.edits === 0 ? EXACT_LEAD : MIN_LEAD;
  return rest.every((other) => other.edits - pick.edits >= lead) ? pick.name : null;
}
