import { useEffect, useState } from 'react';
import type { ItemRef } from '../../shared/types';
import { WarningIcon } from '../ui/icons';
import { ItemIcon } from '../ui/ItemIcon';
import { SkeletonRows } from '../ui/Skeleton';

// More than this is a name too short to narrow much down: the rest is only counted.
const MAX_SHOWN = 6;

function explanation(candidates: number): string {
  if (candidates === 0) {
    return 'No item comes close to this reading, so it may be a misread. It has no price of its own.';
  }
  const settle = 'Hover this listing in a shop during a scan, and its tooltip names the item.';
  return candidates === 1
    ? `One item comes close, but not close enough to be sure. ${settle}`
    : `More than one item fits this name, so it has no price of its own. ${settle}`;
}

type Props = {
  name: string;
  onOpenItem: (item: ItemRef) => void;
};

// What the card shows for a name with no item, in place of its figures: never a guess, and
// no price, because a cut-off name's listings can be several different items.
export function NameCandidates({ name, onOpenItem }: Props) {
  const [candidates, setCandidates] = useState<ItemRef[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    window.shellApi
      .getItemCandidates(name)
      .then((result) => {
        if (current) setCandidates(result);
      })
      .catch((err) => {
        if (current) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      current = false;
    };
  }, [name]);

  return (
    <div className="name-candidates">
      <p className="evidence-line">
        <span className="low-data">
          <WarningIcon size={16} />
          Not identified
        </span>
      </p>
      {error ? <p className="error">{error}</p> : null}
      {candidates === null ? (
        error ? null : (
          <SkeletonRows count={3} label="Finding items this name fits" />
        )
      ) : (
        <>
          <p className="muted-text">{explanation(candidates.length)}</p>
          {candidates.length > 0 ? (
            <>
              <h3>Could be</h3>
              <ul className="candidate-list">
                {candidates.slice(0, MAX_SHOWN).map((item) => (
                  <li key={item.itemId}>
                    <button className="candidate-row" onClick={() => onOpenItem(item)}>
                      <ItemIcon itemId={item.itemId} />
                      <span className="item-name">{item.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {candidates.length > MAX_SHOWN ? (
                <p className="muted-text small">and {candidates.length - MAX_SHOWN} more</p>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
