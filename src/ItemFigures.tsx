import type { ReactNode } from 'react';
import type { ItemOverview } from '../shared/types';
import { formatDay, formatMesos, roundMesos } from './format';
import { countLabel, headline, sellerLabel } from './headline';
import { WarningIcon } from './icons';
import { MesoGlyph } from './MesoGlyph';
import { PriceChart } from './PriceChart';

type Props = {
  overview: ItemOverview;
  now: Date; // when the overview was loaded: the chart's "today"
  moreFacts?: ReactNode; // more <div><dt/><dd/></div> beside the headline (the item screen's range)
  children?: ReactNode; // between the headline and the chart (the item screen's price check)
  chart?: ReactNode; // instead of the week's chart (the item screen's chart with ranges)
};

// Below an item's name, on the Lookup card and the item screen: what the figures rest on,
// the figure the item leads with (the same one as its list row), the other figures
// beside it, and the chart.
export function ItemFigures({ overview, now, moreFacts, children, chart }: Props) {
  const lead = headline(overview);
  if (lead.kind === 'none' || lead.kind === 'last') {
    return (
      <>
        <p className="evidence-line">Not seen in the last {overview.days} days.</p>
        {lead.kind === 'last' ? (
          <div className="headline">
            <div className="lowest old">
              <MesoGlyph mesos={lead.price} size={44} />
              <div>
                <strong className="num">{formatMesos(lead.price)}</strong>
                <span>
                  {lead.sold ? 'sold for' : 'cheapest asking price'}
                  {overview.stacked ? ' each' : ''}, last seen {formatDay(lead.at)}
                </span>
              </div>
            </div>
          </div>
        ) : null}
        {children}
        {chart}
      </>
    );
  }

  const { count, sellers } = lead.counts;
  const { medianAsking, medianSold, lowestAsking, sales } = overview;
  return (
    <>
      <p className="evidence-line">
        {lead.strength === 'low' ? (
          <>
            <span className="low-data">
              <WarningIcon size={16} />
              Low data
            </span>
            {' · '}
          </>
        ) : null}
        {countLabel(lead.kind, count)} · {sellerLabel(sellers)} · seen on {overview.daysSeen} of the
        last {overview.days} days
      </p>

      <div className="headline">
        <div className="lowest">
          <MesoGlyph mesos={lead.price} size={44} />
          <div>
            <strong className="num">{formatMesos(lead.price)}</strong>
            <span>
              {lead.kind === 'asking' ? 'cheapest asking price' : 'sold for'}
              {overview.stacked ? ' each' : ''}
              {lead.kind === 'asking'
                ? ''
                : count === 1
                  ? ' · 1 sale'
                  : ` · median of ${count} sales`}
            </span>
          </div>
        </div>
        <dl className="facts">
          {lead.kind === 'sold' ? (
            <div>
              <dt>Cheapest asking</dt>
              <dd className="num">
                {lowestAsking !== null ? formatMesos(roundMesos(lowestAsking)) : 'none this week'}
              </dd>
            </div>
          ) : null}
          {medianAsking !== null ? (
            <div>
              <dt>Typical asking</dt>
              <dd className="num">{formatMesos(roundMesos(medianAsking))}</dd>
            </div>
          ) : null}
          {lead.kind === 'asking' ? (
            <div>
              <dt>Sold for</dt>
              <dd className="num">
                {medianSold !== null ? (
                  <>
                    {formatMesos(roundMesos(medianSold))}{' '}
                    <span className="fact-note">{countLabel('sold', sales.count)}</span>
                  </>
                ) : (
                  'none seen'
                )}
              </dd>
            </div>
          ) : null}
          {moreFacts}
        </dl>
      </div>

      {children}

      {chart ??
        (overview.daysSeen >= 2 ? (
          <PriceChart overview={overview} now={now} />
        ) : (
          <p className="muted-text chart-wait">
            A price chart appears once this item has been seen on two different days.
          </p>
        ))}
    </>
  );
}
