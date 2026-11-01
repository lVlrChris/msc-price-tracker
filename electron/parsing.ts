// Turning OCR text into data. No Electron or database imports, so tests can load it.

const PRICE_LINE = /^(\d+)\s*for\s*([\d,]+)\s*mesos/i;

// "1 for 12,999 mesos" -> { bundle: 1, price: 12999 }; null if it doesn't look like a price line.
export function parsePriceLine(text: string): { bundle: number; price: number } | null {
  const match = PRICE_LINE.exec(text);
  if (!match) return null;
  return { bundle: Number(match[1]), price: Number(match[2].replaceAll(',', '')) };
}

// Character names are letters and digits only; anything else OCR adds is noise.
export function cleanSellerName(text: string): string {
  return text.replace(/[^A-Za-z0-9]/g, '');
}

// A tooltip's title starts with a small bullet, which OCR sometimes reads as "~", "+"
// or a quote mark. Item names start with a letter or digit, so drop anything before.
export function cleanTooltipTitle(text: string): string {
  return text.replace(/^[^A-Za-z0-9]+/, '').trim();
}
