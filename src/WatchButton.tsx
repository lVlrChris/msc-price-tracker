import { BellIcon } from './icons';

type Props = {
  watched: boolean;
  onToggle: () => void;
};

// The item card's watch toggle. It only shows the state it's given; whoever renders it
// keeps the watchlist and decides what a click does.
export function WatchButton({ watched, onToggle }: Props) {
  return (
    <button className="watch-button" aria-pressed={watched} onClick={onToggle}>
      <BellIcon size={16} filled={watched} />
      {watched ? 'Watching' : 'Watch'}
    </button>
  );
}

// The mark after a watched item's name in the Prices list.
export function WatchedMark() {
  return (
    <span className="watched-mark" title="On your watchlist">
      <BellIcon size={14} filled />
      <span className="sr-only">Watched</span>
    </span>
  );
}
