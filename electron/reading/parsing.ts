// Turning OCR text into data. No Electron or database imports, so tests can load it.

// The price: thousands in groups of three after a comma, a space or both ("12,999",
// "44 999", "24, 555": OCR sometimes misses or spaces out the comma), or plain digits.
// Only whole groups of three, so "5 0" isn't read as 50.
const PRICE_LINE = /^(\d+)\s*for\s*(\d{1,3}(?:,?\s?\d{3})+|[\d,]+)\s*mesos/i;

// "1 for 12,999 mesos" -> { bundle: 1, price: 12999 }; null if it doesn't look like a price line.
export function parsePriceLine(text: string): { bundle: number; price: number } | null {
  const match = PRICE_LINE.exec(text);
  if (!match) return null;
  return { bundle: Number(match[1]), price: Number(match[2].replace(/[,\s]/g, '')) };
}

// An empty shop slot reads as junk: no price line, and a name OCR is unsure of or that
// has fewer than two letters ("|", a backslash, "S"). Every item name has at least two.
export function isEmptySlot(name: string, nameConfidence: number, hasPrice: boolean): boolean {
  if (hasPrice) return false;
  const letters = name.match(/[a-z]/gi)?.length ?? 0;
  return nameConfidence < 50 || letters < 2;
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

// An enhanced item's tooltip title ends in its level, "Cat's Eye (+5)", which the row
// and the item catalog don't show. OCR reads the brackets as "(", "{" or not at all.
const ENHANCEMENT = /\s*[({]?\+\d+[)}]?$/;

export function withoutEnhancement(title: string): string {
  return title.replace(ENHANCEMENT, '');
}

// An item's own name with the level its tooltip's title ends in, "Cat's Eye (+5)": the title
// itself can have a misread letter ("Bronze Qre").
export function withEnhancementOf(title: string, itemName: string): string {
  const level = title.match(ENHANCEMENT)?.[0].match(/\d+/)?.[0];
  return level === undefined ? itemName : `${itemName} (+${level})`;
}
