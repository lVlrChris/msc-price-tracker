import { useEffect, useState } from 'react';
import type { ChartRange, ItemListing, ItemOverview, ItemRef, PriceContext } from '../shared/types';
import { dataStrength } from './data-strength';
import { formatAgo, formatMesos, formatMesosShort, parseMesos } from './format';
import { countLabel, sellerLabel } from './headline';
import { BackIcon, WarningIcon } from './icons';
import { ItemFigures } from './ItemFigures';
import { ItemIcon } from './ItemIcon';
import { MesoGlyph } from './MesoGlyph';
import { PriceChart } from './PriceChart';
import { LOW_CONFIDENCE } from './ocr-confidence';
import { SoldCoin } from './SoldCoin';
import { cheaperThan, verdict } from './verdict';
import { VerdictMark } from './VerdictMark';
import { WatchButton } from './WatchButton';

// The item screen's window: the same week as the Lookup card.
const DAYS = 7;
// What getItemListings returns at most; at the cap, the table says so.
const LISTINGS_CAP = 500;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Props = {
  item: ItemRef;
  watched: boolean;
  onToggleWatch: () => void;
  onBack: () => void;
};

type Loaded = {
  overview: ItemOverview;
  listings: ItemListing[];
  context: PriceContext; // this week's for-sale prices per unit, for the price check
  at: Date;
};

// Everything about one item (docs/wireframes.md, Item detail): its figures, "is this a
// good price?", the chart, and every listing behind them.
export function ItemDetail({ item, watched, onToggleWatch, onBack }: Props) {
  const { itemId, name } = item;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Three questions at once: Promise.all waits for all of them, and fails if one does.
  useEffect(() => {
    let current = true;
    const ref = { itemId, name };
    Promise.all([
      window.shellApi.getItemOverview(ref),
      window.shellApi.getItemListings(ref, DAYS),
      window.shellApi.getPriceContext([ref], null),
    ])
      .then(([overview, listings, [context]]) => {
        if (current) setLoaded({ overview, listings, context, at: new Date() });
      })
      .catch((err) => {
        if (current) setError(errorText(err));
      });
    return () => {
      current = false;
    };
  }, [itemId, name]);

  // Escape goes back, like the arrow. (In a filled price box it clears the box instead,
  // and stops the key there: see PriceCheck.)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  return (
    <div className="detail-page">
      <article className="item-card detail-card">
        <div className="item-heading">
          <button className="icon-button back" title="Back to Lookup (Esc)" onClick={onBack}>
            <BackIcon size={20} />
            <span className="sr-only">Back to Lookup</span>
          </button>
          <ItemIcon itemId={itemId} large />
          <h2 className="item-title">{name}</h2>
          {itemId !== null ? <WatchButton watched={watched} onToggle={onToggleWatch} /> : null}
        </div>
        {error ? <p className="error">{error}</p> : null}
        {loaded === null ? (
          <div className="card-skeleton" aria-busy="true" />
        ) : (
          <ItemFigures
            overview={loaded.overview}
            now={loaded.at}
            moreFacts={<RangeFact listings={loaded.listings} />}
            chart={<RangeChart item={item} week={loaded.overview} weekAt={loaded.at} />}
          >
            <PriceCheck context={loaded.context} />
          </ItemFigures>
        )}
      </article>

      {loaded ? <ListingsTable listings={loaded.listings} /> : null}
    </div>
  );
}

const RANGES: { range: ChartRange; label: string; long: string }[] = [
  { range: '24h', label: '24h', long: '24 hours' },
  { range: '7d', label: '7d', long: '7 days' },
  { range: '30d', label: '30d', long: '30 days' },
];

// The chart with its range: the week by default (already loaded with the figures), or the
// last 24 hours by the hour, or 30 days, loaded when chosen. The figures above stay on
// the week either way.
function RangeChart({ item, week, weekAt }: { item: ItemRef; week: ItemOverview; weekAt: Date }) {
  const { itemId, name } = item;
  const [range, setRange] = useState<ChartRange>('7d');
  const [loaded, setLoaded] = useState<{
    range: ChartRange;
    overview: ItemOverview;
    at: Date;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (range === '7d') return;
    let current = true;
    window.shellApi
      .getItemOverview({ itemId, name }, range)
      .then((overview) => {
        if (current) setLoaded({ range, overview, at: new Date() });
      })
      .catch((err) => {
        if (current) setError(errorText(err));
      });
    return () => {
      current = false;
    };
  }, [range, itemId, name]);

  const shown =
    range === '7d' ? { overview: week, at: weekAt } : loaded?.range === range ? loaded : null;
  const long = RANGES.find((r) => r.range === range)!.long;

  return (
    <div className="range-chart">
      <div className="range-buttons" role="group" aria-label="Chart range">
        {RANGES.map((r) => (
          <button
            key={r.range}
            className={r.range === range ? 'active' : undefined}
            aria-pressed={r.range === range}
            title={`The last ${r.long}`}
            onClick={() => {
              setError(null);
              setRange(r.range);
            }}
          >
            {r.label}
          </button>
        ))}
      </div>
      {error ? (
        <p className="error">{error}</p>
      ) : shown === null ? (
        <div className="chart-skeleton" aria-busy="true" />
      ) : shown.overview.daily.length > 0 || shown.overview.soldPrices.length > 0 ? (
        <PriceChart overview={shown.overview} now={shown.at} />
      ) : (
        <p className="muted-text chart-wait">No listings in the last {long}.</p>
      )}
    </div>
  );
}

// Cheapest to dearest asking price this week, beside the other figures. Whole listing
// prices, like the figures beside it (per-unit prices for stacks are a later step).
function RangeFact({ listings }: { listings: ItemListing[] }) {
  const prices = listings.filter((l) => !l.soldOut).map((l) => l.price);
  if (prices.length < 2) return null;
  const low = Math.round(Math.min(...prices));
  const high = Math.round(Math.max(...prices));
  if (low === high) return null;
  return (
    <div>
      <dt>Range</dt>
      <dd className="num">
        {formatMesosShort(low)} – {formatMesosShort(high)}
      </dd>
    </div>
  );
}

// "Is this a good price?": type a price, see where it falls among this week's listings.
// Same rule as the scan panel's arrows: no answer on low data.
function PriceCheck({ context }: { context: PriceContext }) {
  const [text, setText] = useState('');
  const price = parseMesos(text);
  const enough = dataStrength(context.asking) === 'enough';

  let answer: React.ReactNode;
  if (!enough) {
    answer = (
      <span className="check-answer">
        <span className="low-data">
          <WarningIcon size={16} />
          Too few listings to judge
        </span>{' '}
        · {countLabel('asking', context.asking.count)} from {sellerLabel(context.asking.sellers)}{' '}
        this week
      </span>
    );
  } else if (text.trim() === '') {
    answer = (
      <span className="check-answer muted-text">
        Compared with {countLabel('asking', context.asking.count)} for sale this week.
      </span>
    );
  } else if (price === null) {
    answer = (
      <span className="check-answer muted-text">Type a price like 1,300,000, 1.3m or 300k.</span>
    );
  } else {
    const share = cheaperThan(price, context.unitPrices)!;
    const found = verdict(price, context);
    const percent = Math.round(share * 100);
    const sentence =
      share === 1
        ? 'Cheaper than every listing this week'
        : share === 0
          ? 'Not cheaper than any listing this week'
          : `Cheaper than ${percent}% of listings this week`;
    answer = (
      <span className="check-answer" aria-live="polite">
        {found ? (
          <VerdictMark verdict={found} label={found === 'cheap' ? 'Cheap' : 'Pricey'} />
        ) : null}
        <strong>{sentence}</strong>
      </span>
    );
  }

  return (
    <div className="price-check">
      <label htmlFor="price-check-input">Is this a good price?</label>
      <input
        id="price-check-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // React handles keys on its root element, below the window, and has re-rendered
          // by the time the key reaches the window. So stop it here, not check it there.
          if (e.key === 'Escape' && text !== '') {
            setText('');
            e.stopPropagation();
          }
        }}
        placeholder="Price each, e.g. 1.3m"
        inputMode="decimal"
        disabled={!enough}
        autoComplete="off"
      />
      {answer}
    </div>
  );
}

type Filters = { forSale: boolean; sold: boolean; lowConfidence: boolean };

// Every listing behind the figures, newest first. All of them count in the figures, so all
// show by default; low-confidence ones carry an apricot score and can be hidden. (OCR's
// score is a weak signal: most low-scored readings in real scans are right.)
function ListingsTable({ listings }: { listings: ItemListing[] }) {
  const [show, setShow] = useState<Filters>({ forSale: true, sold: true, lowConfidence: true });
  const isLow = (l: ItemListing) => l.confidence < LOW_CONFIDENCE;
  const counts = {
    forSale: listings.filter((l) => !l.soldOut).length,
    sold: listings.filter((l) => l.soldOut).length,
    lowConfidence: listings.filter(isLow).length,
  };
  const visible = listings.filter(
    (l) => (l.soldOut ? show.sold : show.forSale) && (show.lowConfidence || !isLow(l)),
  );

  const toggle = (key: keyof Filters, label: string) => (
    <button
      className={show[key] ? 'active' : undefined}
      aria-pressed={show[key]}
      onClick={() => setShow((prev) => ({ ...prev, [key]: !prev[key] }))}
    >
      {label} <span className="num muted-text">{counts[key]}</span>
    </button>
  );

  return (
    <section className="listings" aria-labelledby="listings-heading">
      <div className="listings-head">
        <h3 id="listings-heading">Listings · last {DAYS} days</h3>
        <div className="filters" role="group" aria-label="Show">
          {toggle('forSale', 'For sale')}
          {toggle('sold', 'Sold')}
          {toggle('lowConfidence', 'Low confidence')}
        </div>
      </div>

      {listings.length === 0 ? (
        <p className="muted-text">No listings in the last {DAYS} days.</p>
      ) : visible.length === 0 ? (
        <p className="muted-text">No listings match these filters.</p>
      ) : (
        <table className="listings-table">
          <thead>
            <tr>
              <th className="num-col">Price</th>
              <th>Seller</th>
              <th>Shop</th>
              <th>Seen</th>
              <th className="num-col">
                <abbr title="OCR confidence, 0 to 100">Conf.</abbr>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((l) => (
              <ListingRow key={l.id} listing={l} low={isLow(l)} />
            ))}
          </tbody>
        </table>
      )}
      {listings.length >= LISTINGS_CAP ? (
        <p className="muted-text small">Showing the newest {LISTINGS_CAP}.</p>
      ) : null}
    </section>
  );
}

function ListingRow({ listing: l, low }: { listing: ItemListing; low: boolean }) {
  const stack = l.bundle !== null && l.bundle > 1;
  return (
    <tr className={l.soldOut ? 'sold' : undefined}>
      <td className="num-col">
        <span className="listing-price">
          {l.soldOut ? <SoldCoin /> : <MesoGlyph mesos={l.price} size={16} />}
          <span className="num">
            {stack ? <span className="muted-text">{l.bundle} for </span> : null}
            <span className="price">{formatMesos(l.price)}</span>
            {stack ? (
              <span className="muted-text">
                {' '}
                · {formatMesosShort(Math.round(l.price / l.bundle!))}/ea
              </span>
            ) : null}
          </span>
          {l.soldOut ? <span className="sold-tag">sold</span> : null}
        </span>
      </td>
      <td>{l.seller || <span className="muted-text">unknown</span>}</td>
      <td className="shop-cell" title={l.shopTitle}>
        {l.shopTitle || <span className="muted-text">untitled</span>}
      </td>
      <td className="muted-text">{formatAgo(l.seenAt)}</td>
      <td className={low ? 'num-col num warn-text' : 'num-col num muted-text'}>
        {Math.round(l.confidence)}
      </td>
    </tr>
  );
}
