// This week's prices each, as far as they're known, for the target price buttons.
export type PresetPrices = {
  lowest: number | null; // cheapest asking
  typical?: number | null; // median asking
  sold?: number | null; // median sold
  npc?: number | null; // what an NPC shop pays for one; 0 when it pays nothing
};

export type TargetPreset = { label: string; price: number };

// How far under the cheapest the "wait for a deal" button goes.
const DEAL = 0.1;

// The target price buttons, in the order they show: buy at today's price, at the usual
// price, at what it sells for, wait for a deal, or wait until it's under what an NPC pays (buy it,
// sell it to an NPC). A price that isn't known has no button, and neither does an NPC that pays
// nothing.
// Targets are whole mesos (at least 1). The cheapest rounds up, so a target set from it
// still counts that listing as at target; the deal rounds down, so it stays under.
export function targetPresets({
  lowest,
  typical = null,
  sold = null,
  npc = null,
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
  if (npc !== null && npc > 0) add('What an NPC pays', npc);
  return presets;
}

function whole(mesos: number): number {
  return Math.max(1, mesos);
}
