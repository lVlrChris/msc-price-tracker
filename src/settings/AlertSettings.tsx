import {
  playWatchSound,
  saveWatchSound,
  saveWatchVolume,
  WATCH_SOUNDS,
} from '../watchlist/watch-sound';

type Props = {
  soundId: string; // 'off' for none
  volume: number;
  onSound: (id: string) => void;
  onVolume: (volume: number) => void;
};

// Settings → Alerts: the sound for a watched item at or below its target.
export function AlertSettings({ soundId, volume, onSound, onVolume }: Props) {
  const sound = WATCH_SOUNDS.find((s) => s.id === soundId) ?? null;
  const percent = Math.round(volume * 100);

  return (
    <dl className="settings-list">
      <div className="setting">
        <dt>
          <label htmlFor="watch-sound">Alert sound</label>
        </dt>
        <dd>
          <select
            id="watch-sound"
            className="setting-select"
            value={soundId}
            onChange={(e) => {
              const id = e.target.value;
              onSound(id);
              saveWatchSound(id === 'off' ? null : id);
              // Picking one plays it, so you can go through the list by ear.
              playWatchSound(WATCH_SOUNDS.find((s) => s.id === id) ?? null, volume, {
                restart: true,
              });
            }}
          >
            <option value="off">Off</option>
            {WATCH_SOUNDS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <span className="setting-help">
            Plays during a scan when a watched item is at or below your target.
          </span>
        </dd>
        <button
          onClick={() => playWatchSound(sound, volume, { restart: true })}
          disabled={!sound || volume === 0}
        >
          Play
        </button>
      </div>

      <div className="setting">
        <dt>
          <label htmlFor="watch-volume">Volume</label>
        </dt>
        <dd>
          <span className="range-field">
            <input
              id="watch-volume"
              type="range"
              min={0}
              max={100}
              step={5}
              value={percent}
              disabled={!sound}
              aria-valuetext={`${percent}%`}
              onChange={(e) => {
                const next = Number(e.target.value) / 100;
                onVolume(next);
                saveWatchVolume(next);
              }}
              // Heard when you let go, not on every step while dragging.
              onPointerUp={() => playWatchSound(sound, volume, { restart: true })}
              onKeyUp={() => playWatchSound(sound, volume, { restart: true })}
            />
            <span className="setting-value num">{percent}%</span>
          </span>
          <span className="setting-help">
            {sound ? 'Applies from the next sound, also during a scan.' : 'The sound is off.'}
          </span>
        </dd>
      </div>
    </dl>
  );
}
