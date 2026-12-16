import { formatAgo, formatDurationWords, formatExp } from '../ui/format';
import { lastHour, type LastHour } from './last-hour';
import { msToLevel, neededExp, type Training } from './training';

const percent = (value: number) => `${value.toFixed(2)}%`;

// How far you are in this level, with what the last hour added to it in the bar's bright part, and
// how long the next level takes at this pace.
export function LevelBar({
  training,
  rate,
  now,
}: {
  training: Training;
  rate: number | null;
  now: number;
}) {
  const progress = training.current.progress;
  if (!progress || !training.hour) {
    return (
      <section className="training-level" aria-label="Level">
        <div className="level-bar" aria-hidden="true" />
        <p>
          <span>Level —</span>
        </p>
      </section>
    );
  }
  const level = progress.last.percent;
  const hour = lastHour(training.hour, level, now);
  const fresh = hour.levelUps > 0 ? level : Math.min(level, Math.max(0, hour.gained));
  const toLevel = msToLevel(progress, rate);

  return (
    <section className="training-level num" aria-label="Level">
      <div className="level-bar" aria-hidden="true">
        <span style={{ width: `${level - fresh}%` }} />
        <span className="fresh" style={{ width: `${fresh}%` }} />
      </div>
      <p>
        <span title={`This level needs about ${formatExp(neededExp(progress))} EXP`}>
          Level <strong>{percent(level)}</strong>
        </span>
        <span>
          <Gained hour={hour} now={now} />
          {hour.deaths > 0 ? ` · ${hour.deaths} ${hour.deaths === 1 ? 'death' : 'deaths'}` : ''}
          {' · next in '}
          {toLevel === null ? '—' : <strong>{formatDurationWords(toLevel)}</strong>}
        </span>
      </p>
    </section>
  );
}

function Gained({ hour, now }: { hour: LastHour; now: number }) {
  if (hour.levelledAt !== null) {
    const ago = formatAgo(new Date(hour.levelledAt), new Date(now));
    return (
      <>
        {hour.levelUps === 1 ? 'levelled up ' : `${hour.levelUps} levels up, last `}
        <strong className="level-gained">{ago}</strong>
      </>
    );
  }
  const { gained, over } = hour;
  return (
    <>
      <strong className={gained >= 0 ? 'level-gained' : undefined}>
        {gained < 0 ? '−' : '+'}
        {percent(Math.abs(gained))}
      </strong>
      {over === null ? ' last hour' : ` in ${formatDurationWords(over)}`}
    </>
  );
}
