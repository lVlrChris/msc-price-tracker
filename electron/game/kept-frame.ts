import type { FrameMoment, KeptFrame } from '../../shared/types.js';

// Every moment a kept frame can be for. A file is named after its first moment, so only these
// words ever reach a file name.
export const FRAME_MOMENTS: readonly FrameMoment[] = [
  'shop-new',
  'shop-tooltip',
  'shop-unsure',
  'channel-list',
  'before-fade',
  'after-fade',
  'map',
  'map-unknown',
  'inventory',
  'inventory-scroll',
  'storage',
  'slot-tooltip',
  'slot-missed',
];

// What the scan read is only written to a JSON file for checking by eye, so its shape isn't
// checked field by field: just that it's an object, and not huge.
const MAX_READINGS_LENGTH = 256 * 1024;

// Checks a kept frame's details sent by the scan panel (captures:keep-frame): untrusted until then.
export function isKeptFrame(value: unknown): value is KeptFrame {
  if (typeof value !== 'object' || value === null) return false;
  const frame = value as Record<string, unknown>;
  const { moments, readings } = frame;
  return (
    Number.isInteger(frame.sessionId) &&
    (frame.sessionId as number) > 0 &&
    frame.capturedAt instanceof Date &&
    !Number.isNaN(frame.capturedAt.getTime()) &&
    Array.isArray(moments) &&
    moments.length > 0 &&
    moments.length <= FRAME_MOMENTS.length &&
    moments.every((moment) => FRAME_MOMENTS.includes(moment)) &&
    typeof readings === 'object' &&
    readings !== null &&
    !Array.isArray(readings) &&
    JSON.stringify(readings).length <= MAX_READINGS_LENGTH
  );
}
