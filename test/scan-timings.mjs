// Sums up one scan's timings (Settings → Measure scan speed, src/game/scan-timing.ts).
//
//   npm run timings              the newest session
//   npm run timings -- 12        session 12
//   npm run timings -- path.jsonl
//
// Per kind of look, how long each step takes (median, 90th percentile, slowest) and its share of
// the time between grabs; then, for shop reads, how long a change on screen takes to show.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const folder = path.join(
  process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'),
  'ms-price-tracker',
  'scan-timings',
);

function pickFile(arg) {
  if (arg && arg.endsWith('.jsonl')) return arg;
  if (arg) return path.join(folder, `session-${arg}.jsonl`);
  const files = fs.existsSync(folder)
    ? fs.readdirSync(folder).filter((f) => f.endsWith('.jsonl'))
    : [];
  if (files.length === 0) {
    console.error(
      `No timings in ${folder}. Turn on Settings → Developer → Measure scan speed and scan.`,
    );
    process.exit(1);
  }
  const newest = files
    .map((f) => ({ f, at: fs.statSync(path.join(folder, f)).mtimeMs }))
    .sort((a, b) => b.at - a.at)[0].f;
  return path.join(folder, newest);
}

const file = pickFile(process.argv[2]);
const looks = fs
  .readFileSync(file, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));
if (looks.length === 0) {
  console.error(`${file} is empty.`);
  process.exit(1);
}

const percentile = (sorted, p) =>
  sorted.length === 0 ? NaN : sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
const stats = (values) => {
  const sorted = values.filter((v) => typeof v === 'number').sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    n: sorted.length,
    mean: sorted.length ? sum / sorted.length : NaN,
    p50: percentile(sorted, 0.5),
    p90: percentile(sorted, 0.9),
    max: sorted.at(-1) ?? NaN,
  };
};
const ms = (v) => (Number.isNaN(v) ? '-' : v < 10 ? v.toFixed(1) : String(Math.round(v)));
const pad = (text, width) => String(text).padEnd(width);
const num = (text, width) => String(text).padStart(width);
const row = (label, s, extra = '') =>
  console.log(
    `  ${pad(label, 28)}${num(ms(s.p50), 7)}${num(ms(s.p90), 7)}${num(ms(s.max), 7)}${extra}`,
  );
const header = (title) =>
  console.log(`\n${pad(title, 30)}${num('p50', 7)}${num('p90', 7)}${num('max', 7)}`);

const total = (look) => Object.values(look.steps).reduce((a, b) => a + b, 0);
const span = (looks.at(-1).at - looks[0].at) / 1000;
const clock = `${Math.floor(span / 60)}:${String(Math.round(span % 60)).padStart(2, '0')}`;
console.log(`${path.basename(file)}: ${looks.length} looks in ${clock}`);

// What kinds of look the scan spent its time on.
const kinds = [...new Set(looks.map((l) => l.kind))];
header('Looks: time to the next grab');
for (const kind of kinds) {
  const of = looks.filter((l) => l.kind === kind);
  const time = of.reduce((a, l) => a + total(l), 0);
  const all = looks.reduce((a, l) => a + total(l), 0);
  row(
    `${kind} (${of.length})`,
    stats(of.map(total)),
    `   ${Math.round((100 * time) / all)}% of the time`,
  );
}

// Each kind's steps, in the order they ran, with main's steps under the request they're in.
const MAIN_UNDER = {
  grab: ['grabHelper', 'grabKpx'], // grabKpx: thousands of pixels grabbed (an area or all)
  scan: ['prepare', 'key', 'read', 'icons', 'verdicts', 'record'],
};
for (const kind of kinds) {
  const of = looks.filter((l) => l.kind === kind);
  const steps = [...new Set(of.flatMap((l) => Object.keys(l.steps)))];
  const cycle = of.reduce((a, l) => a + total(l), 0);
  header(`${kind}: steps (ms)`);
  for (const step of steps) {
    const share = of.reduce((a, l) => a + (l.steps[step] ?? 0), 0) / cycle;
    row(step, stats(of.map((l) => l.steps[step])), `   ${Math.round(100 * share)}%`);
    for (const inner of MAIN_UNDER[step] ?? []) {
      const s = stats(of.map((l) => l.main?.[inner]));
      if (s.n > 0) row(`  main: ${inner}`, s);
    }
    if (step === 'scan') {
      // What the request took beyond main's steps: sending the shop's pixels and the answer.
      const inMain = (l) =>
        ['prepare', 'key', 'read', 'verdicts', 'record'].reduce(
          (a, k) => a + (l.main?.[k] ?? 0),
          0,
        );
      row(
        '  sending, both ways',
        stats(of.filter((l) => l.main).map((l) => l.steps.scan - inMain(l))),
      );
    }
  }
  if (kind === 'shop-read') {
    const lines = stats(of.map((l) => l.main?.ocrLines));
    const cached = of.reduce((a, l) => a + (l.main?.ocrCached ?? 0), 0);
    const asked = of.reduce((a, l) => a + (l.main?.ocrLines ?? 0), 0);
    console.log(
      `  OCR lines per read: ${ms(lines.p50)} (p50), ${Math.round((100 * cached) / asked)}% already known`,
    );
    const read = of.filter((l) => l.main && l.main.ocrLines > l.main.ocrCached);
    const perLine = stats(read.map((l) => l.main.ocrWait / (l.main.ocrLines - l.main.ocrCached)));
    row('  OCR wait per new line', perLine);
    row('  OCR prep (main thread)', stats(of.map((l) => l.main?.ocrPrep)));
  }
}

// From a change on screen to the panel showing it. The change came after the previous grab and
// before this frame was drawn: at least the frame's age plus the time to paint, at most the time
// since the previous grab plus the time to paint.
const reads = looks.filter((l) => l.kind === 'shop-read' && typeof l.shownMs === 'number');
if (reads.length > 0) {
  header('A shop change to the panel (ms)');
  row('grab to painted', stats(reads.map((l) => l.shownMs)));
  row('at best (frame age + paint)', stats(reads.map((l) => l.frameAgeMs + l.shownMs)));
  row(
    'at worst (+ since last grab)',
    stats(reads.map((l) => (l.sinceLastGrabMs ?? 0) + l.shownMs)),
  );
  const unpainted = looks.filter((l) => l.kind === 'shop-read' && l.shownMs === null).length;
  if (unpainted > 0) console.log(`  ${unpainted} readings never painted (the panel was covered?)`);
}
