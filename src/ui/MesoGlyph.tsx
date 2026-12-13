import { mesoTier, type MesoTier } from './scale';

// The meso drop that goes with a price: a copper coin, a gold coin, a bundle of
// bills or a sack, like bigger amounts drop as bigger loot in the game. Decorative:
// the price itself is always written next to it.
const DROPS: Record<MesoTier, React.ReactNode> = {
  copper: (
    <>
      <circle cx="12" cy="12" r="8" fill="#c97b3a" stroke="#7e4519" strokeWidth="1.25" />
      <circle cx="12" cy="12" r="4.75" fill="none" stroke="#8f5223" strokeWidth="1.25" />
      <path
        d="M8.5 9.5a4.5 4.5 0 0 1 3-2.25"
        stroke="#e8a466"
        strokeWidth="1.25"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  gold: (
    <>
      <circle cx="12" cy="12" r="8.5" fill="#f2b544" stroke="#9c6914" strokeWidth="1.25" />
      <circle cx="12" cy="12" r="5.25" fill="none" stroke="#b07a1c" strokeWidth="1.25" />
      <path
        d="M8.25 9.25a5 5 0 0 1 3.25-2.5"
        stroke="#ffe3a3"
        strokeWidth="1.25"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  bills: (
    <>
      <rect
        x="3"
        y="6.5"
        width="16"
        height="9"
        rx="1.5"
        fill="#2f7a4a"
        stroke="#1d4f2f"
        strokeWidth="1.25"
        transform="rotate(-8 11 11)"
      />
      <rect
        x="5"
        y="8.5"
        width="16"
        height="9"
        rx="1.5"
        fill="#5bb36c"
        stroke="#2c6b3e"
        strokeWidth="1.25"
      />
      <rect x="11" y="8.5" width="3.5" height="9" fill="#efe6c8" />
      <circle cx="8" cy="13" r="1.5" fill="none" stroke="#2c6b3e" strokeWidth="1.1" />
    </>
  ),
  sack: (
    <>
      <path
        d="M9 5.5h6l-1.5 2.75c3.75 1.75 6 5.25 6 8.25a3.5 3.5 0 0 1-3.5 3.5H8a3.5 3.5 0 0 1-3.5-3.5c0-3 2.25-6.5 6-8.25z"
        fill="#c49a5c"
        stroke="#6e4c22"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path d="M9.75 8.25h4.5" stroke="#6e4c22" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12" cy="15" r="2.75" fill="#f2b544" stroke="#9c6914" strokeWidth="1.1" />
    </>
  ),
};

export function MesoGlyph({ mesos, size = 24 }: { mesos: number; size?: number }) {
  return (
    <svg className="meso-glyph" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {DROPS[mesoTier(mesos)]}
    </svg>
  );
}
