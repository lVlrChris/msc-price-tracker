// This week's prices each, as far as they're known, for the target price buttons.
export type PresetPrices = {
  lowest: number | null; // cheapest asking
  typical?: number | null; // median asking
  sold?: number | null; // median sold
};

export type TargetPreset = { label: string; price: number };

// How far under the cheapest the "wait for a deal" button goes.
const DEAL = 0.1;

// The target price buttons, in the order they show: buy at today's price, at the usual
// price, at what it sells for, or wait for a deal. A price that isn't known has no button.
// Targets are whole mesos (at least 1). The cheapest rounds up, so a target set from it
// still counts that listing as at target; the deal rounds down, so it stays under.
export function targetPresets({
  lowest,
  typical = null,
  sold = null,
}: PresetPrices): TargetPreset[] {
  const presets: TargetPreset[] = [];
  const add = (label: string, price: number) => presets.push({ label, price: whole(price) });
  if (lowest !== null) add('Cheapest now', Math.ceil(lowest));
  if (typical !== null) add('Typical asking', Math.round(typical));
  if (sold !== null) add('Sold for', Math.round(sold));
  if (lowest !== null) {
    const deal = whole(Math.floor(lowest * (1 - DEAL)));
    // At a price of a few mesos, 10% under rounds to the cheapest itself: no deal to offer.
    if (deal < presets[0].price) add('10% under cheapest', deal);
  }
  return presets;
}

function whole(mesos: number): number {
  return Math.max(1, mesos);
}
