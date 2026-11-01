import type { Verdict } from './verdict';

// Cheap or pricey as an arrow: down in Cheap Green, up in Cream Ink (DESIGN.md). Typical
// draws nothing. `label` is the screen-reader text and the tooltip.
export function VerdictMark({ verdict, label }: { verdict: Verdict; label: string }) {
  if (verdict === 'typical') return null;
  return (
    <span className={`verdict ${verdict}`} title={label}>
      <svg
        width={16}
        height={16}
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {verdict === 'cheap' ? (
          <path d="M10 4v12M5 11l5 5 5-5" />
        ) : (
          <path d="M10 16V4M5 9l5-5 5 5" />
        )}
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
