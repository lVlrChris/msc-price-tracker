import type { ItemRef, UnidentifiedName } from '../../shared/types';
import { formatAgo, formatAgoShort } from '../ui/format';
import { itemKey } from './item-ref';

type Props = {
  names: UnidentifiedName[];
  selected: ItemRef | null;
  open: boolean; // start open: nothing above it to look at first
  onSelect: (name: ItemRef) => void;
};

function candidateLabel(candidates: number): string {
  return candidates === 0 ? 'no match' : `${candidates} possible`;
}

// Names with no item: they aren't items, so they keep out of the list above and carry no
// price, which for a cut-off name would mix several items. `open` only sets the state when
// it changes, so in between the disclosure opens and closes by itself, as a <details> does:
// picking a row or one of its candidates leaves it open, for comparing them.
export function UnidentifiedList({ names, selected, open, onSelect }: Props) {
  return (
    <details className="unidentified" open={open}>
      <summary>
        Unidentified <span className="num muted-text">{names.length}</span>
      </summary>
      <p className="muted-text small">
        Names cut off in the shop or misread. Their prices count towards no item.
      </p>
      <ul className="item-list">
        {names.map((name) => (
          <li key={itemKey(name)}>
            <button
              className="unidentified-row"
              aria-current={selected && itemKey(name) === itemKey(selected) ? 'true' : undefined}
              onClick={() => onSelect(name)}
            >
              <span className="unidentified-name">{name.name}</span>
              <span className="evidence">{candidateLabel(name.candidates)}</span>
              <span className="age">
                <span className="age-long">{formatAgo(name.lastSeen)}</span>
                <span className="age-short">{formatAgoShort(name.lastSeen)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
