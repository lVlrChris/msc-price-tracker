import type { MapReading } from '../../shared/types.js';
import { buildCatalog, matchName, normalize, type Catalog } from './name-matching.js';

// Decides which map the minimap's name means. Pure: no database, so it's unit-tested.

export type MapEntry = { id: number; name: string; streetName: string };
export type MapCatalog = { names: Map<number, string>; catalog: Catalog };

type OcrLine = { text: string; confidence: number };
// `check` is the name line read a second time, from a stricter cut of the same pixels.
export type MapLines = { street: OcrLine; name: OcrLine; check: OcrLine };

// The minimized minimap's line split into the full minimap's two: "Hidden Street : Free Market
// <18>" is the street, a colon, then the map. A colon misread or missed leaves the whole line as
// the name, which still matches, since a map is matched by street and name together.
export function barLines(line: OcrLine, check: OcrLine): MapLines {
  const split = ({ text, confidence }: OcrLine) => {
    const colon = text.indexOf(':');
    return colon < 0
      ? { street: { text: '', confidence }, name: { text: text.trim(), confidence } }
      : {
          street: { text: text.slice(0, colon).trim(), confidence },
          name: { text: text.slice(colon + 1).trim(), confidence },
        };
  };
  const { street, name } = split(line);
  return { street, name, check: split(check).name };
}

// Measured: the minimap's lines read at 80 to 96, noise at 40 and below.
const MIN_CONFIDENCE = 60;

// The Roman numeral a name ends in: "The Burnt Land III". Parts with a space between them count
// as one, since a gap read between two strokes would otherwise make II end in I.
const NUMERAL = /(?:\s+[ivxl|]+)+$/i;

// A capital I is one upright stroke, and OCR reads it as I, l or |: "The Burnt Land lll",
// "Forest Up North Vl". In a numeral all three mean i. '' for a name that doesn't end in one.
function numeralIn(name: string): string {
  const numeral = name.trim().match(NUMERAL)?.[0] ?? '';
  return numeral.replace(/\s+/g, '').replace(/[l|]/gi, 'i').toLowerCase();
}

// The name with its numeral written one way, for comparing; the rest is left as it is.
function withPlainNumeral(name: string): string {
  return name.trim().replace(NUMERAL, ` ${numeralIn(name)}`);
}

export function buildMapCatalog(maps: MapEntry[]): MapCatalog {
  return {
    names: new Map(maps.map((map) => [map.id, map.name])),
    // Street and name together, the way the minimap shows them.
    catalog: buildCatalog(
      maps.map((map) => ({
        id: map.id,
        name: `${map.streetName} ${withPlainNumeral(map.name)}`,
        isCash: false,
      })),
    ),
  };
}

const numbersIn = (text: string) => text.match(/\d+/g)?.join() ?? '';

// Numbered maps are one character apart: "Free Market <3>" and "<8>" would each pass as a
// misread of the other, and that's the one mistake that sends you to the wrong room. So
// the name's numbers have to be right, however close the rest is. The same for a numeral:
// "Ant Tunnel II" is never a misread of "Ant Tunnel III".
function matchMap(street: string, name: string, maps: MapCatalog): number | null {
  const match = matchName(`${street} ${withPlainNumeral(name)}`.trim(), false, maps.catalog);
  if (!match) return null;
  const mapName = maps.names.get(match.itemId)!;
  const sameNumber =
    numbersIn(name) === numbersIn(mapName) && numeralIn(name) === numeralIn(mapName);
  return sameNumber ? match.itemId : null;
}

// The map a name means without its street, for training sessions saved with only the name.
// Stricter, with less to go on: every letter has to be right, only a numeral's strokes may
// differ, and a name that several maps share ("Mushroom Garden") stays unmatched.
export function mapByName(name: string, maps: MapCatalog): number | null {
  const key = normalize(withPlainNumeral(name));
  const ids = [...maps.names]
    .filter(([, mapName]) => normalize(withPlainNumeral(mapName)) === key)
    .map(([id]) => id);
  return ids.length === 1 ? ids[0] : null;
}

// A map that isn't in the list keeps what was read, so you still see a name. A numbered
// map needs both reads to agree; if they don't, the number is left out rather than guessed.
// For a numeral the second read only counts when it shows another numeral: it's sometimes junk
// where the first is fine (1 kept frame in 74), and its strokes are plainer than <3> or <8>.
// Null when the lines aren't a map's name at all.
export function mapFromLines(lines: MapLines, maps: MapCatalog): MapReading | null {
  const { street, name, check } = lines;
  if (name.text === '' || Math.min(street.confidence, name.confidence) < MIN_CONFIDENCE) {
    return null;
  }
  const mapId = matchMap(street.text, name.text, maps);
  if (mapId === null) return { mapId: null, name: name.text, rawName: name.text };

  const mapName = maps.names.get(mapId)!;
  if (numbersIn(mapName) !== '' && matchMap(street.text, check.text, maps) !== mapId) {
    const unsure = mapName.replace(/\d+/g, '?');
    return { mapId: null, name: unsure, rawName: unsure };
  }
  const secondNumeral = numeralIn(check.text);
  if (numeralIn(mapName) !== '' && secondNumeral !== '' && secondNumeral !== numeralIn(mapName)) {
    const unsure = mapName.replace(NUMERAL, ' ?');
    return { mapId: null, name: unsure, rawName: unsure };
  }
  return { mapId, name: mapName, rawName: name.text };
}
