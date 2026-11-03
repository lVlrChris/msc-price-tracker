import { useEffect, useState } from 'react';
import type { PlacedMark } from '../shared/types';

// The overlay window over the game (docs/overlay-plan.md): transparent and click-through,
// it only draws the marks the main process places for it, in its own pixels.
export function Overlay() {
  const [marks, setMarks] = useState<PlacedMark[]>([]);

  // The page itself is see-through: the game shows everywhere there's no mark.
  useEffect(() => {
    document.documentElement.classList.add('overlay-page');
    return window.shellApi.onOverlayMarks(setMarks);
  }, []);

  return (
    <div className="overlay" aria-hidden="true">
      {marks.map((mark, i) => (
        <div
          key={i}
          className={`overlay-mark ${mark.kind}`}
          style={{
            left: mark.rect.x,
            top: mark.rect.y,
            width: mark.rect.width,
            height: mark.rect.height,
          }}
        />
      ))}
    </div>
  );
}
