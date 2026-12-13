// The world's sold mark: a violet coin with a lilac ring, as in the price chart. It takes
// the meso drop's place beside a price that sold. Decorative: "sold" is always written too.
export function SoldCoin({ size = 16 }: { size?: number }) {
  return (
    <svg className="meso-glyph" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="var(--sold)" />
      <circle cx="12" cy="12" r="5" fill="none" stroke="var(--sold-ring)" strokeWidth="1.5" />
    </svg>
  );
}
