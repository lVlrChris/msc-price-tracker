import { useState } from 'react';

type Props = {
  itemId: number | null;
  large?: boolean;
};

// The item's own picture from the game, in a Cocoa Deep well. Decorative: the name is
// always written beside it. Names not matched to an item keep the empty well, so names
// stay aligned and the missing picture quietly says "not matched yet".
export function ItemIcon({ itemId, large = false }: Props) {
  // Remembers which id failed to load, so a new id gets its own try.
  const [failedId, setFailedId] = useState<number | null>(null);
  const show = itemId !== null && failedId !== itemId;

  return (
    <span className={large ? 'item-icon item-icon-large' : 'item-icon'} aria-hidden="true">
      {show ? (
        <img
          key={itemId}
          src={`item-icon://item/${itemId}`}
          alt=""
          draggable={false}
          onError={() => setFailedId(itemId)}
        />
      ) : null}
    </span>
  );
}
