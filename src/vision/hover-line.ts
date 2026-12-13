import type { SlotHover } from '../../shared/types';

// What the scan makes of a slot's tooltip right now: what main told (SlotHover), or what the
// panel saw before asking. `none`: no tooltip in sight. `unplaced`: a tooltip, but not which slot
// it's for. `no-window`: neither your inventory nor storage is open.
export type HoverState =
  | SlotHover
  | { kind: 'none' }
  | { kind: 'unplaced' }
  | { kind: 'no-window' };

// The hover line, and whether it's a miss: a tooltip seen but not told. The scan's log says the
// misses in the same words.
export function hoverLine(hover: HoverState): { text: string; miss: boolean } {
  switch (hover.kind) {
    case 'item':
      return { text: `Tooltip: ${hover.name}`, miss: false };
    case 'none':
      return { text: 'No tooltip in sight', miss: false };
    case 'no-window':
      return { text: 'Open your inventory or storage to hover items', miss: false };
    case 'unplaced':
      return { text: 'Tooltip seen, but not which slot', miss: true };
    case 'unread':
      return { text: "That slot isn't read yet. Move off it a moment.", miss: true };
    case 'no-match':
      return {
        text: hover.title
          ? `Read “${hover.title}”, but can't tell which item`
          : "Couldn't read the tooltip's name",
        miss: true,
      };
  }
}
