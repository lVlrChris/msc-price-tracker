import type { MapReading } from '../../shared/types.js';
import { buildCatalog, matchName, type Catalog } from './name-matching.js';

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

export function buildMapCatalog(maps: MapEntry[]): MapCatalog {
  return {
    names: new Map(maps.map((map) => [map.id, map.name])),
    // Street and name together, the way the minimap shows them.
    catalog: buildCatalog(
      maps.map((map) => ({ id: map.id, name: `${map.streetName} ${map.name}`, isCash: false })),
    ),
  };
}

const numbersIn = (text: string) => text.match(/\d+/g)?.join() ?? '';

// Numbered maps are one character apart: "Free Market <3>" and "<8>" would each pass as a
// misread of the other, and that's the one mistake that sends you to the wrong room. So
// the name's numbers have to be right, however close the rest is.
function matchMap(street: string, name: string, maps: MapCatalog): number | null {
  const match = matchName(`${street} ${name}`.trim(), false, maps.catalog);
  if (!match) return null;
  return numbersIn(name) === numbersIn(maps.names.get(match.itemId)!) ? match.itemId : null;
}

// A map that isn't in the list keeps what was read, so you still see a name. A numbered
// map needs both reads to agree; if they don't, the number is left out rather than guessed.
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
  return { mapId, name: mapName, rawName: name.text };
}
