import type { NamedItem } from '../../shared/types';
import type { Pixels } from '../vision/place-reading';
import font from './message-font.json' with { type: 'json' };

// The loot and EXP messages at the bottom right of the game: "You received EXP (+6)",
// "Mushroom Spore x1 earned. (Etc)". White text with a black shadow one pixel to the lower right,
// straight on top of the game, fading out until it's gone. It's hard on the eyes, but every letter
// is exactly the same pixels every time (message-font.json), so no OCR is needed.
//
// What a pixel of text looks like is known too: the text's colour mixed with the game behind it,
// by how far the line has faded. So any text in any place has a score: how much better its pixels
// are explained by that text than by scenery. And there are only a few sentences, so whole
// sentences are scored: the fixed words, a number, and an item's name out of the item list. The
// best one is the reading. Spelling letter by letter went wrong in half the lines (2026-12-15):
// over bright scenery an i passes for a j and "rn" for an m, mostly in words that never change.

// Where a line sits in the game's picture. Measured at 1920x1080.
const LINE_TOP = 165; // from the bottom edge to the top of the lowest, newest line
const BELOW_TOP = 16; // from there to the bottom edge of the area cut out: the line and a margin
export const LINE_PITCH = 14;
const LINE_END = { min: 4, max: 10 }; // from the right edge to where the last letter ends
export const MAX_LINES = 6; // the game shows no more: the next one pushes the oldest out
const MAX_LINE_WIDTH = 420;

// The text's colours and its shadow's, before any fading (measured on a training run, 2026-12-16).
// EXP from a party member's kill is yellow, and so is the party bonus.
type Colour = readonly [number, number, number];
const WHITE: Colour = [255, 255, 255];
const YELLOW: Colour = [255, 255, 33];
const SHADOW: Colour = [0, 0, 0];
const TEXT_SPREAD = 2; // how far fresh text strays from those
const ROWS = 14; // a line's, the last ones for the tails of a p or a bracket
const SHADOW_END = 13; // under a p or a bracket the last row of shadow is never drawn
// The rows of a line no letter reaches: pure scenery, so they say what is behind the text there.
const CLEAR_ROWS = [0, 1, 2, 13];
const CLEAR_REACH = 10; // how far to either side to look for it

const MIN_OPACITY = 0.3; // fainter than this, scenery starts to pass for digits
const MAX_PIXEL_SCORE = 12; // no single pixel decides a letter
const LETTER_COST = 6; // in a name that isn't on the list: scenery mustn't add a comma to it
const MIN_END_SCORE = 30; // for the bracket every message ends in, to look any further
const MIN_AVERAGE = 1; // what a sentence's pixels must score on average to be there at all
const SURE_MARGIN = 8; // how far ahead of the next best digit or name counts as sure
const GIVE_UP = 60; // a name that's this much worse than scenery so far isn't it
const LISTED_SHARE = 0.85; // a name from the list must explain this much of what any letters could

const MAX_DIGITS = 8;
// A name wider than this (in pixels) is cut off: "Arrows for Cros...". Seen: 95 fits, 101 doesn't,
// and a cut name never had room for one more letter at 100. Which it is in between isn't known.
const NAME_WIDTHS = [95, 96, 97, 98, 99];
// The tabs as the game writes them, with the millions an id in that tab starts with.
const TABS = { Etc: 4, Use: 2, Equip: 1, Eqp: 1, 'Set-up': 3, Setup: 3, Cash: 5 };
type Tab = keyof typeof TABS;
// Quest items are in the Etc tab too, with ids of their own.
const isQuestItem = (id: number) => Math.floor(id / 10_000) === 403;

// The part of the game's picture the messages are in: grab or cut out only that.
export function messageArea(frame: { width: number; height: number }) {
  const width = MAX_LINE_WIDTH + LINE_END.max;
  const height = MAX_LINES * LINE_PITCH + 4;
  return {
    x: frame.width - width,
    y: frame.height - LINE_TOP + BELOW_TOP - height,
    width,
    height,
  };
}

type Spot = [x: number, y: number];
type Glyph = { char: string; width: number; lit: Spot[]; shadow: Spot[] };

const GLYPHS = new Map<string, Glyph>(
  Object.entries(font).map(([char, { w, x: left, rows }]) => {
    const lit: Spot[] = [];
    rows.forEach((row, y) =>
      [...row].forEach((pixel, x) => {
        if (pixel === '#') lit.push([left + x, y]);
      }),
    );
    const shadow = lit
      .map(([x, y]): Spot => [x + 1, y + 1])
      .filter(([x, y]) => !lit.some(([lx, ly]) => lx === x && ly === y) && y < SHADOW_END);
    return [char, { char, width: w, lit, shadow }];
  }),
);
const LAST = GLYPHS.get(')')!; // what every sentence ends in
const SPACE_WIDTH = GLYPHS.get(' ')!.width;
const DIGIT_WIDTH = GLYPHS.get('0')!.width; // all digits are as wide
const DIGITS = [...'0123456789'].map((char) => GLYPHS.get(char)!);
// For a name that isn't on the list. A capital I is drawn the same as a small l, so l stands for
// both (sameText).
const NAME_LETTERS = [...GLYPHS.values()].filter(({ char }) =>
  /[A-HJ-Za-z0-9'.,:%&()/+-]/.test(char),
);

export type Message = {
  kind: 'exp' | 'bonus' | 'mesos' | 'item' | 'lost'; // bonus: EXP too, for being in a party
  amount: number;
  name: string | null; // the item's
  itemId: number | null; // null too when the name isn't on the list, or several are cut off to it
  tab: string | null; // the inventory tab it went to, as the game writes it
};

export type MessageLine = Message & {
  text: string;
  row: number; // 0 is the lowest, newest line
  opacity: number; // how far it has faded: 1 is fresh, 0 gone
  listed: boolean; // whether the item's name is on the list, or spelled out letter by letter
  sure: boolean; // a listed name, and no other digit or name came close
};

// Two names as this font shows them: I and l can't be told apart.
export const sameText = (a: string, b: string) => a.replaceAll('I', 'l') === b.replaceAll('I', 'l');

// Text put in a place: where it starts, its letters, and its score.
type Placed = { text: string; left: number; score: number; margin: number; spots: LetterSpot[] };
type LetterSpot = { glyph: Glyph; left: number };
type LetterScore = (glyph: Glyph, left: number) => number;

const SENTENCES = [
  { kind: 'exp', before: 'You received EXP (+' },
  { kind: 'bonus', before: 'Bonus EXP for PARTY (+' },
  { kind: 'mesos', before: 'You have gained mesos (+' },
] as const;
const NO_ITEM = { name: null, itemId: null, tab: null };
const ITEM_SENTENCES = [
  { kind: 'item', after: ' earned. (' },
  { kind: 'lost', after: ' has been lost. (' },
] as const;

// How the game may show a name: whole, or cut off when it's too wide. The dots come straight after
// the last letter: "Sap of Ancient..." without the space that was there (seen 2026-12-22).
function shownAs(name: string): string[] {
  const widthOf = (text: string) =>
    [...text].reduce((sum, char) => sum + (GLYPHS.get(char)?.width ?? 0), 0);
  const shown = NAME_WIDTHS.map((most) => {
    if (widthOf(name) <= most) return name;
    let kept = name;
    while (kept && widthOf(`${kept}...`) > most) kept = kept.slice(0, -1);
    return `${kept.trimEnd()}...`;
  });
  return [...new Set(shown)];
}

// What a name looks like in a message, by its letters from the end: the side they're read from.
type ListedName = { id: number | null; name: string };
// `items`: every item cut off to the same text, or looking the same.
type ShownName = { shown: string; items: NamedItem[]; glyphs: Glyph[] };

// Which of a shown name's items it is. "Orange Mushro..." fits a cap and a T-shirt, but only the
// cap goes to the Etc tab, as the message says. When several still fit, the text is all there is to
// know. Except that a quest item gives way to one that isn't: "Glowing Mushr..." is the spore that
// monsters drop by the dozen, not the Glowing Mushroom of a quest. A cut name with nothing in that
// tab is an item the list doesn't have, that only starts the same.
function itemOf({ shown, items }: ShownName, tab: string): ListedName {
  const inTab = items.filter(({ id }) => Math.floor(id / 1_000_000) === TABS[tab as Tab]);
  const isCut = !items.some(({ name }) => sameText(name, shown));
  if (isCut && inTab.length === 0) return { id: null, name: shown };
  const fits = inTab.length > 0 ? inTab : items;
  const usual = fits.filter(({ id }) => !isQuestItem(id));
  const [first, ...rest] = usual.length > 0 ? usual : fits;
  if (rest.length === 0) return first;
  return { id: null, name: rest.every((i) => sameText(i.name, first.name)) ? first.name : shown };
}

// Reads the messages with the names an item can have, one entry a name.
export function createMessageReader(items: Iterable<NamedItem>) {
  const names = new Map<string, ShownName>();
  for (const { id, name } of items) {
    if (!name) continue;
    for (const shown of shownAs(name)) {
      const glyphs = [...shown].reverse().map((char) => GLYPHS.get(char));
      if (!glyphs.every((glyph) => glyph !== undefined)) continue;
      // Names that look the same are read as one; the tab can still tell them apart (itemOf).
      const key = shown.replaceAll('I', 'l');
      const before = names.get(key);
      if (!before) names.set(key, { shown, items: [{ id, name }], glyphs });
      else if (!before.items.some((item) => item.name === name)) before.items.push({ id, name });
    }
  }
  const nameList = [...names.values()];
  // `area` is the frame's messageArea.
  return (area: Pixels): MessageLine[] => readMessages(area, nameList);
}

function readMessages(area: Pixels, names: ShownName[]): MessageLine[] {
  const { width, height, data } = area;

  const readRow = (top: number, row: number): MessageLine | null => {
    // What's behind the text around each column: its average colour, and how much it varies.
    const behind = (column: number) => {
      const from = Math.max(0, column - CLEAR_REACH);
      const to = Math.min(width - 1, column + CLEAR_REACH);
      const mean = [0, 0, 0];
      let squares = 0;
      let count = 0;
      for (const row of CLEAR_ROWS) {
        for (let x = from; x <= to; x++) {
          const i = ((top + row) * width + x) * 4;
          for (let c = 0; c < 3; c++) {
            mean[c] += data[i + c];
            squares += data[i + c] ** 2;
          }
          count++;
        }
      }
      for (let c = 0; c < 3; c++) mean[c] /= count;
      const variance = squares / (3 * count) - mean.reduce((sum, m) => sum + m * m, 0) / 3;
      return { mean, spread: Math.sqrt(Math.max(0, variance)) + 6 };
    };
    const scenery: ReturnType<typeof behind>[] = [];
    const sceneryAt = (x: number) => (scenery[x] ??= behind(x));

    // How much better each pixel is explained by text of this colour than by scenery alone, worked
    // out once per pixel: every letter that could cover it asks.
    const pixelScores = (colour: Colour, opacity: number) => {
      const scores = new Float64Array(width * ROWS).fill(NaN);
      const through = 1 - opacity;
      return (x: number, y: number) => {
        const at = y * width + x;
        if (!Number.isNaN(scores[at])) return scores[at];
        const i = ((top + y) * width + x) * 4;
        const { mean, spread } = sceneryAt(x);
        const textSpread = through * spread + TEXT_SPREAD;
        let asText = 0;
        let asScenery = 0;
        for (let c = 0; c < 3; c++) {
          asText += ((data[i + c] - colour[c] * opacity - through * mean[c]) / textSpread) ** 2;
          asScenery += ((data[i + c] - mean[c]) / spread) ** 2;
        }
        // Log-likelihoods, the three channels counted as one: they rise and fall together.
        const score = (asScenery - asText) / 6 + Math.log(spread / textSpread);
        scores[at] = Math.max(-MAX_PIXEL_SCORE, Math.min(MAX_PIXEL_SCORE, score));
        return scores[at];
      };
    };
    const letterScores = (colour: Colour, opacity: number): LetterScore => {
      const asLit = pixelScores(colour, opacity);
      const asShadow = pixelScores(SHADOW, opacity);
      return ({ width: cell, lit, shadow }, left) => {
        let score = 0;
        for (const [x, y] of lit) score += asLit(left + x, y);
        for (const [x, y] of shadow) {
          const own = asShadow(left + x, y);
          // Beyond its cell the next letter may be drawn over it.
          score += x < cell ? own : Math.max(own, asLit(left + x, y));
        }
        return score;
      };
    };

    // How opaque these letters are, from how much brighter they are than their own shadows.
    // Fading mixes both with the scenery, so what the scenery itself differs by is left out.
    const opacityOf = (spots: LetterSpot[]) => {
      const average = (kind: 'lit' | 'shadow') => {
        let text = 0;
        let scenery = 0;
        let count = 0;
        for (const spot of spots) {
          for (const [x, y] of spot.glyph[kind]) {
            const i = ((top + y) * width + spot.left + x) * 4;
            const { mean } = sceneryAt(spot.left + x);
            text += (data[i] + data[i + 1]) / 2; // red and green: the same in white and yellow
            scenery += (mean[0] + mean[1]) / 2;
            count++;
          }
        }
        return { text: text / count, scenery: scenery / count };
      };
      const lit = average('lit');
      const shadow = average('shadow');
      const behind = lit.scenery - shadow.scenery;
      const opacity = (lit.text - shadow.text - behind) / (WHITE[0] - SHADOW[0] - behind);
      return Math.max(0, Math.min(1, opacity));
    };

    // `text` put before `from`.
    const put = (text: string, from: Placed, score: LetterScore): Placed => {
      let { left, score: total } = from;
      const spots = [...from.spots];
      for (let i = text.length - 1; i >= 0; i--) {
        const glyph = GLYPHS.get(text[i])!;
        left -= glyph.width;
        if (left < 0) return { ...from, score: -Infinity };
        total += score(glyph, left);
        spots.push({ glyph, left });
      }
      return { text: text + from.text, left, score: total, margin: from.margin, spots };
    };

    // Every number that could be before `from`: the best digits for each length, with and without
    // commas. Digits are all as wide, so each one is picked on its own.
    const numbers = (from: Placed, score: LetterScore): (Placed & { amount: number })[] => {
      const found: (Placed & { amount: number })[] = [];
      for (const commas of [false, true]) {
        let placed = from;
        let digits = '';
        for (let n = 1; n <= MAX_DIGITS; n++) {
          if (commas && n > 1 && n % 3 === 1) placed = put(',', placed, score);
          const left = placed.left - DIGIT_WIDTH;
          if (left < 0) break;
          const [best, next] = DIGITS.map((glyph) => ({ glyph, score: score(glyph, left) })).sort(
            (a, b) => b.score - a.score,
          );
          const margin = Math.min(placed.margin, best.score - next.score);
          placed = { ...put(best.glyph.char, placed, score), margin };
          digits = best.glyph.char + digits;
          if ((!commas || n > 3) && !digits.startsWith('0')) {
            found.push({ ...placed, amount: Number(digits) });
          }
        }
      }
      return found;
    };

    // The best name from the list before `from`.
    const listedName = (
      from: Placed & { tab: string },
      score: LetterScore,
    ): (Placed & ListedName) | null => {
      let best: { candidate: ShownName; score: number } | null = null;
      let second = 0;
      // The same letter in the same place comes up for many names.
      const known: Map<Glyph, number>[] = [];
      for (const candidate of names) {
        let left = from.left;
        let total = 0;
        for (const glyph of candidate.glyphs) {
          left -= glyph.width;
          if (left < 0) {
            total = -Infinity;
            break;
          }
          const here = (known[left] ??= new Map());
          let own = here.get(glyph);
          if (own === undefined) here.set(glyph, (own = score(glyph, left)));
          total += own;
          if (total < -GIVE_UP) break;
        }
        if (total > (best?.score ?? 0)) {
          second = best?.score ?? 0;
          best = { candidate, score: total };
        } else if (total > second) second = total;
      }
      if (!best) return null;
      const margin = Math.min(from.margin, best.score - second);
      const { candidate } = best;
      return { ...put(candidate.shown, from, score), margin, ...itemOf(candidate, from.tab) };
    };

    // The best row of any letters before `from`: what a name that isn't on the list looks like.
    const spelledName = (from: Placed, score: LetterScore): Placed & { name: string } => {
      type Spelled = { score: number; text: string };
      const nothing: Spelled = { score: 0, text: '' };
      const known = new Map<number, Spelled>();
      const read = (right: number): Spelled => {
        const before = known.get(right);
        if (before) return before;
        let best = nothing;
        for (const glyph of NAME_LETTERS) {
          const left = right - glyph.width;
          if (left < 0) continue;
          const own = score(glyph, left) - LETTER_COST;
          if (own <= 0) continue;
          const rest = read(left);
          if (own + rest.score > best.score) {
            best = { score: own + rest.score, text: rest.text + glyph.char };
          }
        }
        // A space explains nothing, so it's only worth it for what's on its other side.
        if (right !== from.left && right > SPACE_WIDTH) {
          const rest = read(right - SPACE_WIDTH);
          if (rest.score > best.score && !rest.text.endsWith(' ')) {
            best = { score: rest.score, text: `${rest.text} ` };
          }
        }
        known.set(right, best);
        return best;
      };
      const name = read(from.left).text.trim();
      return { ...put(name, from, score), name };
    };

    type Sentence = Placed & Message & { listed: boolean };
    const sentenceBefore = (end: number, score: LetterScore): Sentence | null => {
      const start: Placed = { text: '', left: end, score: 0, margin: Infinity, spots: [] };
      let best: Sentence | null = null;
      const offer = (sentence: Sentence) => {
        if (sentence.score > (best?.score ?? 0)) best = sentence;
      };

      for (const number of numbers(put(')', start, score), score)) {
        for (const { kind, before } of SENTENCES) {
          const placed = put(before, number, score);
          offer({ ...placed, kind, amount: number.amount, ...NO_ITEM, listed: true });
        }
      }

      // The end of an item's sentence says by itself which one it is, before any name is tried.
      type Tail = Placed & Pick<Message, 'kind' | 'amount'> & { tab: string };
      let tail: Tail | null = null;
      for (const tab of Object.keys(TABS)) {
        const placedTab = put(`${tab})`, start, score);
        for (const { kind, after } of ITEM_SENTENCES) {
          const words = put(after, placedTab, score);
          if (words.score <= (tail?.score ?? 0) / 2) continue;
          for (const number of numbers(words, score)) {
            const placed = put(' x', number, score);
            if (placed.score > (tail?.score ?? 0)) {
              tail = { ...placed, kind, amount: number.amount, tab };
            }
          }
        }
      }
      if (tail && tail.score > 0) {
        const whole = spelledName(tail, score);
        const cut = spelledName(put('...', tail, score), score);
        const spelled = cut.score > whole.score ? { ...cut, name: `${cut.name}...` } : whole;
        const listed = listedName(tail, score);
        const isListed =
          listed !== null &&
          listed.score - tail.score >= LISTED_SHARE * (spelled.score - tail.score);
        const named = isListed ? listed : spelled;
        if (named.name !== '') {
          const { kind, amount, tab } = tail;
          const itemId = isListed ? listed.id : null;
          offer({ ...named, kind, amount, tab, itemId, listed: isListed });
        }
      }
      return best;
    };

    let found: { sentence: Sentence; opacity: number } | null = null;
    for (let end = width - LINE_END.max; end <= width - LINE_END.min; end++) {
      const last = { glyph: LAST, left: end - LAST.width };
      const guess = opacityOf([last]);
      if (guess < MIN_OPACITY / 2) continue;
      // The bracket says which colour it is.
      const [white, yellow] = [WHITE, YELLOW].map((c) => letterScores(c, guess)(LAST, last.left));
      if (Math.max(white, yellow) < MIN_END_SCORE) continue;
      const colour = white >= yellow ? WHITE : YELLOW;
      // It alone gives a rough opacity; the sentence read with it gives a better one.
      const rough = sentenceBefore(end, letterScores(colour, guess));
      if (!rough) continue;
      const opacity = opacityOf(rough.spots);
      if (opacity < MIN_OPACITY) continue;
      const sentence = sentenceBefore(end, letterScores(colour, opacity));
      if (sentence && sentence.score > (found?.sentence.score ?? 0)) found = { sentence, opacity };
    }
    if (!found) return null;
    const { sentence, opacity } = found;
    const pixels = sentence.spots.reduce(
      (sum, { glyph }) => sum + glyph.lit.length + glyph.shadow.length,
      0,
    );
    if (sentence.score < MIN_AVERAGE * pixels) return null;
    const { kind, amount, name, itemId, tab, text, listed, margin } = sentence;
    return {
      kind,
      amount,
      name,
      itemId,
      tab,
      text,
      row,
      opacity,
      listed,
      sure: listed && margin >= SURE_MARGIN,
    };
  };

  const lines: MessageLine[] = [];
  for (let row = 0; row < MAX_LINES; row++) {
    const top = height - BELOW_TOP - row * LINE_PITCH;
    if (top < 0) break;
    const line = readRow(top, row);
    if (line) lines.push(line);
  }
  return lines;
}
