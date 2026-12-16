// Live test: how well can the loot and EXP messages at the bottom right of the game be read?
// Run it while you play, and stop it with Ctrl+C (or give it a number of minutes):
//
//   npm run check:messages
//   npm run check:messages -- 10
//
// It prints every new message as it reads it, and at the end checks itself: the EXP in the
// messages should add up to what the EXP bar rose by, which the app reads exactly. Read-only: it
// only receives the window's picture. The corner of the screen is saved at every new message, and
// whenever the bar rose without one, as test data.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { PNG } from 'pngjs';
import { CaptureHelper } from '../electron-dist/game/capture-helper.js';
import { readExpLine } from '../src/training/exp-reading.ts';
import { createMessageLog } from '../src/training/message-log.ts';
import { createMessageReader, messageArea } from '../src/training/message-reading.ts';
import { addSample, startProgress } from '../src/training/training.ts';

const LOOK_EVERY_MS = 200;
const MAX_SAVED = 500;
// The bar and the message may change a look apart.
const SETTLE_MS = 1500;

const root = path.join(import.meta.dirname, '..');
const appData = path.join(process.env.APPDATA, 'ms-price-tracker');
const minutes = Number(process.argv[2] ?? Infinity);

// The item names, from a copy of the app's database: only one program may have it open.
async function itemNames() {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'message-check-'));
  try {
    fs.cpSync(path.join(appData, 'database'), copy, { recursive: true });
    const db = new PGlite(copy, { extensions: { pg_trgm } });
    const { rows } = await db.query('select min(id) as id, name from items group by name');
    await db.close();
    return rows;
  } finally {
    fs.rmSync(copy, { recursive: true, force: true });
  }
}

function gameWindow() {
  const handle = execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    '(Get-Process MapleStory -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1).MainWindowHandle',
  ])
    .toString()
    .trim();
  if (!handle) throw new Error("MapleStory isn't running.");
  return handle;
}

const toPixels = ({ width, height, pixels }) => ({ width, height, data: pixels });

// Where the "EXP." label is: along the bottom of the window.
function findExpLabel(frame) {
  const label = PNG.sync.read(fs.readFileSync(path.join(root, 'src/assets/exp-label.png')));
  let best = { difference: Infinity, x: 0, y: 0 };
  for (let y = Math.max(0, frame.height - 80); y <= frame.height - label.height; y++) {
    for (let x = 0; x <= frame.width - label.width; x++) {
      let difference = 0;
      for (let ly = 0; ly < label.height && difference < best.difference; ly++) {
        for (let lx = 0; lx < label.width; lx++) {
          const a = ((y + ly) * frame.width + x + lx) * 4;
          const b = (ly * label.width + lx) * 4;
          difference += Math.abs(frame.data[a + 1] - label.data[b + 1]);
        }
      }
      if (difference < best.difference) best = { difference, x, y };
    }
  }
  const average = best.difference / (label.width * label.height);
  return average < 25 ? { x: best.x, y: best.y } : null;
}

console.log('Getting the item names…');
const readMessages = createMessageReader(await itemNames());
const helper = new CaptureHelper(path.join(root, 'capture-helper/out/CaptureHelper.exe'));
const capture = await helper.open(gameWindow());
await helper.waitForFrame(capture, 3000);
const first = toPixels(await helper.grab(capture));
const label = findExpLabel(first);
const corner = messageArea(first);
if (!label) console.log("Can't find the EXP bar, so the messages can't be checked against it.");
const bar = label && { x: label.x, y: label.y, width: 160, height: 24 };

const now = bar && readExpLine(toPixels(await helper.grab(capture, bar)), { x: 0, y: 0 });
if (now) console.log(`The EXP bar says ${now.exp} (${now.percent}%).`);
else if (bar) console.log("The EXP bar is there, but can't be read right now.");

const startedAt = new Date();
const stamp = startedAt.toISOString().replace(/[:.]/g, '-');
const folder = path.join(appData, 'captures', `messages-${stamp}`);
fs.mkdirSync(folder, { recursive: true });
let saved = 0;
function save(frame, name) {
  if (saved++ >= MAX_SAVED) return;
  const png = new PNG({ width: frame.width, height: frame.height });
  frame.pixels.copy(png.data);
  fs.writeFileSync(path.join(folder, `${name}.png`), PNG.sync.write(png));
}

const isExp = (m) => m.kind === 'exp' || m.kind === 'bonus';
const log = createMessageLog();
const messages = [];
const gains = []; // what the bar rose by, and when
const seen = []; // every look with messages, to try other ways to read a run later
const missed = [];
let progress = null;
let looks = 0;
let readMs = 0;
let slowestMs = 0;
let stopping = false;
process.on('SIGINT', () => (stopping = true));

console.log(
  `Reading. ${Number.isFinite(minutes) ? `Stops after ${minutes} min` : 'Ctrl+C stops'}.\n`,
);
while (!stopping && Date.now() - startedAt < minutes * 60_000) {
  const lookedAt = Date.now();
  const frame = await helper.grab(capture, corner);
  const before = performance.now();
  const lines = readMessages(toPixels(frame));
  const fresh = log.add(lines, lookedAt);
  const took = performance.now() - before;
  readMs += took;
  slowestMs = Math.max(slowestMs, took);
  looks++;
  if (lines.length > 0 || seen.at(-1)?.lines.length > 0) seen.push({ at: lookedAt, lines });

  for (const line of fresh) {
    messages.push({ ...line, at: lookedAt });
    const doubt = line.sure ? '' : line.listed ? '  (not sure)' : '  (name not on the item list)';
    const time = new Date(lookedAt).toLocaleTimeString();
    console.log(`${time}  ${line.text}  ${Math.round(line.opacity * 100)}%${doubt}`);
  }
  if (fresh.length > 0) save(frame, `${lookedAt}-message`);

  if (bar) {
    const exp = readExpLine(toPixels(await helper.grab(capture, bar)), { x: 0, y: 0 });
    if (exp) {
      const sample = { ...exp, at: lookedAt };
      const next = progress ? addSample(progress, sample) : startProgress(sample);
      const gained = next.gained - (progress?.gained ?? 0);
      if (gained > 0) gains.push({ at: lookedAt, gained, frame, checked: false });
      progress = next;
    }
    for (const gain of gains) {
      if (gain.checked || lookedAt - gain.at < SETTLE_MS) continue;
      gain.checked = true;
      const near = messages.some((m) => isExp(m) && Math.abs(m.at - gain.at) <= SETTLE_MS);
      if (!near) {
        missed.push({ at: gain.at, gained: gain.gained });
        save(gain.frame, `${gain.at}-missed-${gain.gained}-exp`);
        console.log(`  the EXP bar rose by ${gain.gained}, but no message was read`);
      }
      gain.frame = null;
    }
  }
  await new Promise((done) => setTimeout(done, Math.max(0, lookedAt + LOOK_EVERY_MS - Date.now())));
}
await helper.close(capture);
helper.stop();

// A total can hide a message missed here and one counted twice there. So also each burst on its own:
// the kills up to a quiet moment.
const QUIET_MS = 1200;
const bursts = [];
for (const event of [
  ...gains.map(({ at, gained }) => ({ at, bar: gained, read: 0 })),
  ...messages.filter(isExp).map(({ at, amount }) => ({ at, bar: 0, read: amount })),
].sort((a, b) => a.at - b.at)) {
  const last = bursts.at(-1);
  if (last && event.at - last.to <= QUIET_MS) {
    last.to = event.at;
    last.bar += event.bar;
    last.read += event.read;
  } else bursts.push({ from: event.at, to: event.at, bar: event.bar, read: event.read });
}
const wrong = bursts.filter((b) => b.bar !== b.read);
const tooFew = wrong.reduce((sum, b) => sum + Math.max(0, b.bar - b.read), 0);
const tooMany = wrong.reduce((sum, b) => sum + Math.max(0, b.read - b.bar), 0);

const of = (kind) => messages.filter((m) => m.kind === kind);
const total = (kind) => of(kind).reduce((sum, m) => sum + m.amount, 0);
const items = {};
for (const m of of('item')) items[m.name] = (items[m.name] ?? 0) + m.amount;
const barExp = progress?.gained ?? 0;
const report = {
  startedAt,
  minutes: Math.round((Date.now() - startedAt) / 6000) / 10,
  looks,
  averageReadMs: Math.round((readMs / Math.max(1, looks)) * 10) / 10,
  slowestReadMs: Math.round(slowestMs),
  exp: {
    messages: messages.filter(isExp).length,
    fromMessages: total('exp') + total('bonus'),
    partyBonus: total('bonus'),
    fromBar: barExp,
    missed,
    bursts: { total: bursts.length, tooFew, tooMany, wrong },
  },
  mesos: total('mesos'),
  items,
  notSure: messages.filter((m) => !m.sure).map((m) => m.text),
  messages,
};
fs.writeFileSync(path.join(folder, 'report.json'), JSON.stringify(report, null, 2));
fs.writeFileSync(
  path.join(folder, 'looks.json'),
  JSON.stringify({ looks: seen, gains: gains.map(({ at, gained }) => ({ at, gained })) }),
);

console.log(`\n${messages.length} messages in ${report.minutes} min.`);
console.log(`EXP      ${report.exp.fromMessages} from ${report.exp.messages} messages`);
if (barExp > 0) {
  const share = ((100 * report.exp.fromMessages) / barExp).toFixed(1);
  console.log(`EXP bar  rose by ${barExp}: the messages add up to ${share}% of that`);
  console.log(
    `Bursts   ${bursts.length - wrong.length} of ${bursts.length} add up exactly; ${tooFew} EXP missed, ${tooMany} too much`,
  );
} else console.log("EXP bar  didn't rise, so there's nothing to check the messages against");
console.log(`Mesos    ${report.mesos}`);
for (const [name, count] of Object.entries(items)) console.log(`Item     ${name} x${count}`);
console.log(
  `Not sure ${report.notSure.length}${report.notSure.length ? `: ${report.notSure.join(' · ')}` : ''}`,
);
console.log(`Reading  ${report.averageReadMs} ms on average, ${report.slowestReadMs} ms at most`);
console.log(`Saved in ${folder}`);
