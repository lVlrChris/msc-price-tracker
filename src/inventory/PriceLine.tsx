import { formatMesos } from '../ui/format';
import { each, priceLine } from './price-line';

// The week's other listings as dots from cheap to dear, and your price as a mark among them. Dashed
// while there's nothing to show. The dots say nothing the words beside them don't, so screen
// readers get only the words.
export function PriceLine({ unitPrices, yours }: { unitPrices: number[]; yours: number | null }) {
  const line = priceLine(unitPrices, yours);
  if (!line) {
    return (
      <div className="price-line off" aria-hidden>
        <div className="price-line-track" />
        <p className="price-line-words">
          <span>cheap</span>
          <span>expensive</span>
        </p>
      </div>
    );
  }
  const count = unitPrices.length;
  const dearest = unitPrices[count - 1];
  const title = line.dearer > 0 ? `${line.dearer} dearer than this line shows` : undefined;
  // Your price's words stand under its mark, and the count gives way when they'd meet.
  const meets = line.yours !== null && line.yours > 50;
  return (
    <div className="price-line" title={title}>
      <div className="price-line-track" aria-hidden>
        {line.dots.map(({ at, level }, index) => (
          <i key={index} style={{ left: `${at}%`, bottom: `${level * 7}px` }} />
        ))}
        {line.yours !== null ? <b style={{ left: `${line.yours}%` }} /> : null}
      </div>
      <p className="price-line-words num">
        {yours !== null && line.yours !== null ? (
          <span
            className="price-line-yours"
            style={{ left: `clamp(3rem, ${line.yours}%, calc(100% - 3rem))` }}
          >
            yours {yours < 10 ? yours.toFixed(2) : formatMesos(Math.round(yours))}
          </span>
        ) : null}
        <span className={meets ? 'price-line-count left' : 'price-line-count'}>
          {count === 1 ? '1 listing' : `${count} listings, up to ${each(dearest)}`}
        </span>
      </p>
    </div>
  );
}
