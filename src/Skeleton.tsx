import type { CSSProperties } from 'react';

// Placeholders shaped like what's coming, shown while it loads: the same height as the real
// thing, so nothing moves when it arrives. They stay invisible for the first 300ms (in CSS:
// `.skeleton`), so a quick load never flashes one, then breathe in opacity, row after row.

// Name lengths that vary like real ones, so a list of placeholders reads as a list.
const NAME_WIDTHS = ['56%', '38%', '64%', '46%', '70%', '42%', '52%', '34%'];

// The row's place in the list, for the breath to run down it (`--i` in App.css).
function order(i: number): CSSProperties {
  return { '--i': i } as CSSProperties;
}

type RowsProps = {
  count: number;
  label: string; // what's loading, for screen readers: "Loading prices"
  icon?: boolean; // a row with an item icon tile
  className?: string; // the real list's class, so the rows sit where its rows will
};

// List rows: the icon tile, a name with a shorter line under it, and a figure at the right.
export function SkeletonRows({ count, label, icon = true, className = 'item-list' }: RowsProps) {
  return (
    <ul className={`${className} skeleton`} aria-busy="true" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="ghost-row" style={order(i)} aria-hidden="true">
          {icon ? <span className="ghost-tile" /> : null}
          <span className="ghost-text">
            <span className="ghost-line" style={{ width: NAME_WIDTHS[i % NAME_WIDTHS.length] }} />
            <span className="ghost-line small" />
          </span>
          <span className="ghost-line figure" />
        </li>
      ))}
    </ul>
  );
}

// One line of text still loading, inline where the text will be.
export function SkeletonText({ width, label }: { width: string; label: string }) {
  return (
    <span className="skeleton skeleton-inline" role="status" aria-label={label}>
      <span className="ghost-line" style={{ width }} />
    </span>
  );
}

// The item panel below its heading: the evidence line, the headline price with its facts, the
// chart and the first listings.
export function SkeletonCard() {
  return (
    <div className="skeleton skeleton-card" aria-busy="true" aria-label="Loading the item">
      <span className="ghost-line evidence" style={order(0)} />
      <div className="ghost-headline" style={order(1)}>
        <span className="ghost-tile drop" />
        <span className="ghost-line price" />
      </div>
      <div className="ghost-facts" style={order(2)}>
        <span className="ghost-line" />
        <span className="ghost-line" />
        <span className="ghost-line" />
      </div>
      <SkeletonChart />
      <div className="ghost-listings" style={order(4)}>
        <span className="ghost-line heading" />
        {[0, 1, 2].map((i) => (
          <span key={i} className="ghost-line" />
        ))}
      </div>
    </div>
  );
}

// The chart's plot: its gridlines, still waiting for the line.
export function SkeletonChart() {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading the chart">
      <div className="ghost-chart" style={order(3)}>
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

// A shop you just opened in the game, still being read: its title, seller and the six rows a
// shop shows at once, as ledger lines of the real rows' height. The game panel shows it only
// once the reading has taken a while, so it appears at once (`now`).
export function SkeletonShop() {
  return (
    <section className="scan-shop skeleton now" aria-busy="true" aria-label="Reading the shop">
      <div className="shop-head" aria-hidden="true">
        <span className="ghost-line shop-title-ghost" />
        <span className="ghost-line small shop-meta-ghost" />
      </div>
      <ol className="scan-rows" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="scan-row" style={order(i)}>
            <span className="ghost-tile" />
            <span className="ghost-line" style={{ width: NAME_WIDTHS[i] }} />
            <span className="ghost-line figure" />
          </li>
        ))}
      </ol>
    </section>
  );
}

// A thin bar under the game panel's header while it works on something you're waiting for:
// starting up, or reading a shop you just opened. `at`: the panel already waited before showing
// it, so it appears at once.
export function BusyBar({ label, at = 'later' }: { label: string; at?: 'now' | 'later' }) {
  return (
    <span
      className={at === 'now' ? 'busy-bar now' : 'busy-bar'}
      role="progressbar"
      aria-label={label}
    />
  );
}
