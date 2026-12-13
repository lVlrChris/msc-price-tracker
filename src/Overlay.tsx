import { useEffect, useState } from 'react';
import type { OverlayMarkKind, PlacedMark } from '../shared/types';
import { BellIcon, QuestionIcon } from './ui/icons';
import { VerdictMark } from './prices/VerdictMark';

// The overlay window over the game (docs/overlay-plan.md): transparent and click-through,
// it only draws the marks the main process places for it, in its own pixels. Each marked
// row gets small dark badges at the right end of its price line, where the line leaves room.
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
          className="overlay-row"
          style={{
            left: mark.rect.x,
            top: mark.rect.y,
            width: mark.rect.width,
            height: mark.rect.height,
          }}
        >
          {mark.kinds.map((kind) => (
            <Badge key={kind} kind={kind} />
          ))}
        </div>
      ))}
    </div>
  );
}

// The scan panel's marks, with a question for an unsure reading, each on a dark disc so it
// reads on the game's pale shop window.
function Badge({ kind }: { kind: OverlayMarkKind }) {
  return (
    <span className={`overlay-badge ${kind}`}>
      {kind === 'unsure' ? <QuestionIcon size={14} /> : null}
      {kind === 'cheap' ? <VerdictMark verdict="cheap" label="Cheap" /> : null}
      {kind === 'npc' ? <VerdictMark verdict="npc" label="Below what an NPC pays" /> : null}
      {kind === 'watched' || kind === 'target' ? <BellIcon size={14} filled /> : null}
    </span>
  );
}
