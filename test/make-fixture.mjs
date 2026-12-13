// Turns frames the scan kept (Settings â†’ Collect test frames) into test fixtures. For each frame
// it crops what each reader looks at (the shop, the minimap, the channel list, the inventory and
// storage) into the right folder of test/fixtures/, and adds its expected answer to that folder's
// expected.json. The answer starts as what the scan read; you confirm each value, or type the
// right one.
//
//   npm run fixture                   the latest scan's frames that aren't fixtures yet
//   npm run fixture -- session-124    that scan's
//   npm run fixture -- <frame.png>    one frame
//
// Only crops go into the repo: a whole frame shows your character and mesos, so the frames stay in
// the captures folder. Each fixture notes the frame it came from in `from`, which is also how a
// frame already used is skipped. A frame you pass on gets a .skip file beside it, so it isn't
// offered again.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { PNG } from 'pngjs';
import * as prettier from 'prettier';

const APP_DATA = path.join(process.env.APPDATA ?? '', 'ms-price-tracker');
const CAPTURES = path.join(APP_DATA, 'captures');
const ICON_CACHE = path.join(APP_DATA, 'item-icons');
const FIXTURES = path.join(import.meta.dirname, 'fixtures');
const SHOPS = path.join(FIXTURES, 'shops');
const LOCATION = path.join(FIXTURES, 'location');
const INVENTORY = path.join(FIXTURES, 'inventory');

// The app's own layout, which the crops have to match.
const TOOLTIP_MARGIN = 100; // src/scan/ScanPanel.tsx: OCR gets the shop and this much right and below
const MINIMAP_TITLE = { x: 6, y: 7 }; // where the title label sits in the minimap crops
const MINIMAP_CROP = { width: 240, height: 170 };
const NAME_FROM_TITLE = 43; // src/vision/place-reading.ts MINIMAP.textX
const BAR_BUTTONS_WIDTH = 74; // src/assets/minimap-bar.png
const BAR_CROP_HEIGHT = 30;
// Around the top-left cell, with the margins the hand-made crops have (21 to 24 px, 73 to 81 px).
const CHANNEL_CROP = { left: 24, top: 82, width: 610, height: 245 };
const WINDOW_SIZE = {
  inventory: { width: 207, height: 290 },
  storage: { width: 415, height: 360 },
}; // src/vision/inventory-window.ts SIZE
const TOOLTIP_ROOM = { right: 200, below: 150 }; // a slot's tooltip can open past the window
const COLUMNS = 5;

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
// One answer per line, read in turn: `rl.question` drops lines that arrive before it asks, which
// loses answers piped in.
const lines = rl[Symbol.asyncIterator]();

async function prompt(text) {
  process.stdout.write(text);
  const { value, done } = await lines.next();
  if (done) throw new Error('No more answers: stopped.');
  return value;
}

// --- Asking -------------------------------------------------------------------------------------

// Shows the value the scan read; Enter keeps it, anything else replaces it.
async function ask(question, value) {
  const shown = value === null || value === undefined || value === '' ? '' : ` [${value}]`;
  const answer = (await prompt(`  ${question}${shown}: `)).trim();
  return answer === '' ? value : answer;
}

// A number, or none: "-" for none. Commas are fine ("18,999").
async function askNumber(question, value) {
  for (;;) {
    const answer = await ask(question, value === null ? '-' : value.toLocaleString('en-US'));
    if (answer === '-' || answer === null) return null;
    const number = Number(String(answer).replace(/,/g, ''));
    if (Number.isInteger(number) && number >= 0) return number;
    console.log('  A whole number, or - for none.');
  }
}

async function yes(question, fallback = true) {
  const answer = (await prompt(`${question} ${fallback ? '[Y/n]' : '[y/N]'} `)).trim();
  if (answer === '') return fallback;
  return /^y/i.test(answer);
}

const slug = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'fixture';

// A fixture's name: the suggestion unless you type another, never one that's taken.
async function askName(folder, suggestion) {
  let name = slug(suggestion);
  for (let n = 2; fs.existsSync(path.join(folder, `${name}.png`)); n++) {
    name = `${slug(suggestion)}-${n}`;
  }
  for (;;) {
    const answer = await ask('Fixture name', name);
    if (!/^[a-z0-9-]+$/.test(answer)) console.log('  Lowercase letters, digits and dashes only.');
    else if (fs.existsSync(path.join(folder, `${answer}.png`))) console.log('  That one exists.');
    else return answer;
  }
}

// --- Files --------------------------------------------------------------------------------------

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
// Formatted like the rest of the repo, so a new fixture is the only change in the file.
async function writeJson(file, value) {
  const options = { ...(await prettier.resolveConfig(file)), filepath: file };
  fs.writeFileSync(file, await prettier.format(JSON.stringify(value, null, 2), options));
}

// A rectangle of the frame, clipped to it, and where the crop starts in the frame.
function crop(frame, x, y, width, height) {
  const left = Math.max(0, x);
  const top = Math.max(0, y);
  const right = Math.min(frame.width, x + width);
  const bottom = Math.min(frame.height, y + height);
  const png = new PNG({ width: right - left, height: bottom - top });
  PNG.bitblt(frame, png, left, top, png.width, png.height, 0, 0);
  return { png, x: left, y: top };
}

const savePng = (file, png) => fs.writeFileSync(file, PNG.sync.write(png));

// Every frame a fixture was made from.
function usedFrames() {
  const used = new Set();
  const add = (entries) => Object.values(entries ?? {}).forEach((e) => e.from && used.add(e.from));
  add(readJson(path.join(SHOPS, 'expected.json')).shops);
  const location = readJson(path.join(LOCATION, 'expected.json'));
  add(location.minimaps);
  add(location.bars);
  add(location.channelLists);
  add(readJson(path.join(INVENTORY, 'expected.json')).windows);
  return used;
}

// The kept frames to go through, oldest first: their PNG, JSON, and `from` id.
function framesToMake(arg) {
  const kept = (folder) =>
    fs
      .readdirSync(folder)
      .filter((file) => /Z-[a-z-]+\.json$/.test(file))
      .sort()
      .map((file) => path.join(folder, file));
  let files;
  if (arg && arg.endsWith('.png')) files = [arg.replace(/\.png$/, '.json')];
  else if (arg && arg.endsWith('.json')) files = [arg];
  else {
    const sessions = fs
      .readdirSync(CAPTURES)
      .filter((name) => /^session-\d+$/.test(name))
      .map((name) => path.join(CAPTURES, name))
      .filter((folder) => kept(folder).length > 0)
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    const folder = arg ? path.join(CAPTURES, arg) : sessions[0];
    if (!folder || !fs.existsSync(folder)) throw new Error('No kept frames found.');
    files = kept(folder);
  }
  const used = usedFrames();
  return files
    .map((json) => {
      const from = `${path.basename(path.dirname(json))}/${path.basename(json, '.json')}`;
      return { json, png: json.replace(/\.json$/, '.png'), from };
    })
    .filter((frame) => !used.has(frame.from) && !fs.existsSync(skipFile(frame)));
}

const skipFile = ({ json }) => json.replace(/\.json$/, '.skip');
const skip = (frame) => fs.writeFileSync(skipFile(frame), '');

function openImage(file) {
  // Your default image viewer, so you can check the values against the frame.
  spawn('cmd', ['/c', 'start', '', file], { detached: true, stdio: 'ignore' }).unref();
}

// --- Each kind of fixture -----------------------------------------------------------------------

async function makeShop(frame, shop, from) {
  console.log(`\nShop "${shop.title}" by ${shop.seller}`);
  const { region, layoutOrigin } = shop;
  const cut = crop(
    frame,
    region.x,
    region.y,
    region.width + TOOLTIP_MARGIN,
    region.height + TOOLTIP_MARGIN,
  );
  const entry = { from, origin: { x: layoutOrigin.x - cut.x, y: layoutOrigin.y - cut.y } };
  // A title or seller misread the same way every time is harmless (test/ocr-check.mjs): the
  // reading stays, and the screen's spelling goes beside it.
  const title = await ask('Title as on screen', shop.title);
  entry.title = shop.title;
  if (title !== shop.title) entry.titleOnScreen = title;
  const seller = await ask('Seller as on screen', shop.seller);
  entry.seller = shop.seller;
  if (seller !== shop.seller) entry.sellerOnScreen = seller;
  const covered = await ask(
    'Rows under the tooltip, or - for none',
    shop.coveredSlots.length ? shop.coveredSlots.map((slot) => slot + 1).join(', ') : '-',
  );
  entry.coveredSlots =
    covered === '-'
      ? []
      : String(covered)
          .split(/[\s,]+/)
          .filter(Boolean)
          .map((row) => Number(row) - 1);
  if (shop.tooltip || (await yes('  Is a tooltip open?', false))) {
    const title = await ask('Tooltip title', shop.tooltip?.title ?? '');
    entry.tooltip = { title, slots: shop.tooltip?.slots ?? [] };
  } else {
    entry.tooltip = null;
  }

  entry.rows = [];
  for (const row of shop.rows) {
    const price = row.price === null ? 'price not read' : row.price.toLocaleString('en-US');
    const sold = row.soldOut ? ' · sold out' : '';
    const line = `Row ${row.slot + 1}: ${row.name} · ${row.bundle ?? '?'} for ${price}${sold}`;
    const answer = (await prompt(`  ${line}  [Enter: right · e: edit] `)).trim();
    const fixed = { slot: row.slot, name: row.name, bundle: row.bundle, price: row.price };
    let soldOut = row.soldOut;
    let onScreen = row.name;
    if (/^e/i.test(answer)) {
      onScreen = await ask('Name as on screen', row.name);
      fixed.bundle = await askNumber('Bundle', row.bundle);
      fixed.price = await askNumber('Price', row.price);
      soldOut = await yes('  Sold out?', row.soldOut);
    }
    entry.rows.push({
      ...fixed,
      soldOut,
      ...(onScreen !== row.name ? { nameOnScreen: onScreen } : {}),
    });
  }

  const name = await askName(SHOPS, `${shop.seller}-${path.basename(from).replace(/^.*Z-/, '')}`);
  savePng(path.join(SHOPS, `${name}.png`), cut.png);
  const file = path.join(SHOPS, 'expected.json');
  const expected = readJson(file);
  expected.shops[name] = entry;
  await writeJson(file, expected);
  console.log(`  Saved test/fixtures/shops/${name}.png`);
}

async function makeMinimap(frame, minimap, map, from) {
  // Frames kept before 2026-11-28 have no size: they were all full size.
  const size = minimap.size ?? 'full';
  if (size === 'bar') return makeMinimapBar(frame, minimap, map, from);
  console.log(`
Minimap (${size}): ${map?.rawName ?? 'no name read'}`);
  const { title, name: nameRegion } = minimap;
  const width = Math.max(
    MINIMAP_CROP.width,
    nameRegion ? MINIMAP_TITLE.x + NAME_FROM_TITLE + nameRegion.width + 12 : 0,
  );
  const cut = crop(
    frame,
    title.x - MINIMAP_TITLE.x,
    title.y - MINIMAP_TITLE.y,
    width,
    MINIMAP_CROP.height,
  );
  // The small size shows no name, so there's nothing to read: only that none is found.
  const mapName = nameRegion ? await ask("Map name, both lines' second", map?.rawName ?? '') : null;
  const street = nameRegion ? await ask('Street (the first line), or - to not check it', '-') : '-';
  const name = await askName(LOCATION, `minimap-${mapName ?? 'small'}`);
  savePng(path.join(LOCATION, `${name}.png`), cut.png);
  const file = path.join(LOCATION, 'expected.json');
  const expected = readJson(file);
  expected.minimaps[name] = {
    from,
    title: { x: title.x - cut.x, y: title.y - cut.y },
    nameWidth: nameRegion?.width ?? null,
    street: street === '-' ? null : street,
    name: mapName,
  };
  await writeJson(file, expected);
  console.log(`  Saved test/fixtures/location/${name}.png`);
}

// The minimized minimap: a bar with the name left of its buttons (`minimap.title`), from the
// name's left end to past the buttons.
async function makeMinimapBar(frame, minimap, map, from) {
  console.log(`
Minimap (bar): ${map?.rawName ?? 'no name read'}`);
  const { title: buttons, name: nameRegion } = minimap;
  const left = Math.max(0, nameRegion.x - MINIMAP_TITLE.x);
  const top = Math.max(0, buttons.y - MINIMAP_TITLE.y);
  const cut = crop(frame, left, top, buttons.x + BAR_BUTTONS_WIDTH + 12 - left, BAR_CROP_HEIGHT);
  const mapName = await ask('Map name, after the colon', map?.rawName ?? '');
  const street = await ask('Street, before the colon', 'Hidden Street');
  const name = await askName(LOCATION, `minimap-bar-${mapName}`);
  savePng(path.join(LOCATION, `${name}.png`), cut.png);
  const file = path.join(LOCATION, 'expected.json');
  const expected = readJson(file);
  expected.bars ??= {};
  expected.bars[name] = {
    from,
    buttons: { x: buttons.x - cut.x, y: buttons.y - cut.y },
    nameWidth: nameRegion.width,
    street,
    name: mapName,
  };
  await writeJson(file, expected);
  console.log(`  Saved test/fixtures/location/${name}.png`);
}

async function makeChannelList(frame, list, from) {
  console.log('\nChannel list');
  const cut = crop(
    frame,
    list.at.x - CHANNEL_CROP.left,
    list.at.y - CHANNEL_CROP.top,
    CHANNEL_CROP.width,
    CHANNEL_CROP.height,
  );
  const yours = await askNumber('Your channel', list.yours);
  const selected = await askNumber('Selected channel', list.selected);
  const name = await askName(LOCATION, `channel-${yours}-selected-${selected}`);
  savePng(path.join(LOCATION, `${name}.png`), cut.png);
  const file = path.join(LOCATION, 'expected.json');
  const expected = readJson(file);
  expected.channelLists[name] = { from, yours, selected };
  await writeJson(file, expected);
  console.log(`  Saved test/fixtures/location/${name}.png`);
}

// Copies the icons of the items a fixture shows into the test's own small icon set, so the
// matcher test can name them. Items you corrected by hand have no id here; those are listed.
async function addIcons(items) {
  const file = path.join(INVENTORY, 'icons', 'catalog.json');
  const catalog = readJson(file);
  const known = new Set(catalog.map((item) => item.id));
  let added = 0;
  for (const item of items) {
    if (known.has(item.id)) continue;
    const icon = path.join(ICON_CACHE, `${item.id}.png`);
    if (!fs.existsSync(icon)) continue;
    fs.copyFileSync(icon, path.join(INVENTORY, 'icons', `${item.id}.png`));
    catalog.push({ id: item.id, name: item.name, category: item.category });
    known.add(item.id);
    added++;
  }
  if (added > 0) await writeJson(file, catalog);
  return added;
}

async function makeWindow(frame, kind, window, grids, slotTooltip, from) {
  const label = kind === 'inventory' ? 'Inventory' : 'Storage';
  console.log(`\n${label}${window.tab ? `, tab ${window.tab}` : ''}`);
  const size = WINDOW_SIZE[kind];
  const room = slotTooltip ? TOOLTIP_ROOM : { right: 0, below: 0 };
  const cut = crop(
    frame,
    window.at.x,
    window.at.y,
    size.width + room.right,
    size.height + room.below,
  );
  const tab = await ask('Open tab', window.tab ?? '');
  const tooltip = slotTooltip ? await ask("The slot tooltip's item", slotTooltip) : null;

  const items = [];
  const corrected = [];
  const expectedGrids = [];
  for (const grid of grids) {
    if (grid.owner === 'storage') console.log("  Storage's own items:");
    else if (kind === 'storage') console.log('  Your inventory, in storage:');
    const slots = [];
    for (const read of grid.slots) {
      const row = Math.floor(read.slot / COLUMNS);
      const col = read.slot % COLUMNS;
      const what = read.shared
        ? `one of ${read.items.map((item) => item.name).join(' / ')}`
        : (read.item ?? 'unknown');
      const count = read.quantity === null ? '' : ` Ã— ${read.quantity}`;
      const answer = (
        await prompt(
          `  Row ${row + 1}, column ${col + 1}: ${what}${count}  [Enter: right · e: edit] `,
        )
      ).trim();
      let item = read.item;
      let quantity = read.quantity;
      let shared = read.shared;
      if (/^e/i.test(answer)) {
        const typed = await ask('Item, or - for unknown', read.item ?? '-');
        item = typed === '-' ? null : typed;
        shared = item === null && read.shared;
        quantity = await askNumber('Number', read.quantity);
        if (item !== null && item !== read.item) corrected.push(item);
      }
      if (item === read.item || shared) items.push(...read.items);
      slots.push({
        row,
        col,
        item: shared ? null : item,
        ...(shared ? { sharedIcon: true } : {}),
        quantity,
      });
    }
    expectedGrids.push({
      ...(kind === 'storage' ? { side: grid.owner === 'storage' ? 'left' : 'right' } : {}),
      tab: grid.tab,
      x: grid.at.x - cut.x,
      y: grid.at.y - cut.y,
      slots,
    });
  }

  const name = await askName(INVENTORY, `${kind}-${tab}${tooltip ? '-tooltip' : ''}`);
  savePng(path.join(INVENTORY, `${name}.png`), cut.png);
  const file = path.join(INVENTORY, 'expected.json');
  const expected = readJson(file);
  expected.windows[name] = { from, kind, tab, ...(tooltip ? { tooltip } : {}) };
  if (expectedGrids.length > 0) expected.fixtures[name] = { grids: expectedGrids };
  await writeJson(file, expected);
  const added = await addIcons(items);
  console.log(`  Saved test/fixtures/inventory/${name}.png`);
  if (added > 0) console.log(`  Added ${added} item icons to test/fixtures/inventory/icons.`);
  if (corrected.length > 0) {
    console.log(
      `  Not in the test's icons, so its grid test fails until they're added: ${corrected.join(', ')}`,
    );
  }
}

// --- Going through the frames -------------------------------------------------------------------

async function makeFrame(entry, index, total) {
  const { json, png, from } = entry;
  const kept = readJson(json);
  const { readings } = kept;
  console.log(`\n=== ${index} of ${total}: ${from} (${kept.moments.join(', ')})`);
  const parts = [];
  if (readings.shop) parts.push('shop');
  if (readings.minimap) parts.push('minimap');
  if (readings.channelList?.at) parts.push('channel list');
  for (const kind of ['inventory', 'storage']) {
    if (readings.windows?.[kind]) parts.push(kind);
  }
  // Frames kept before 2026-11-10 evening don't say where the minimap and the channel list were.
  if (!('minimap' in readings) && (readings.place?.map || readings.channelList)) {
    console.log('Kept before frames recorded where the minimap and channel list are: shops only.');
  }
  if (parts.length === 0) {
    console.log('Nothing a reader found in this frame, so nothing to make a fixture of.');
    skip(entry);
    return;
  }
  openImage(png);
  console.log(`Shows: ${parts.join(', ')}. Opened the frame in your image viewer.`);
  const answer = (await prompt('Make fixtures from it? [Y/n/q] ')).trim();
  if (/^q/i.test(answer)) return 'quit';
  if (/^n/i.test(answer)) return skip(entry);

  const frame = PNG.sync.read(fs.readFileSync(png));
  if (readings.shop && (await yes('Make the shop a fixture?'))) {
    await makeShop(frame, readings.shop, from);
  }
  if (readings.minimap && (await yes('Make the minimap a fixture?'))) {
    await makeMinimap(frame, readings.minimap, readings.place?.map ?? null, from);
  }
  if (readings.channelList?.at && (await yes('Make the channel list a fixture?'))) {
    await makeChannelList(frame, readings.channelList, from);
  }
  for (const kind of ['inventory', 'storage']) {
    const window = readings.windows?.[kind];
    if (!window || !(await yes(`Make the ${kind} a fixture?`))) continue;
    const grids = (readings.grids ?? []).filter((grid) => grid.kind === kind);
    await makeWindow(frame, kind, window, grids, readings.slotTooltip, from);
  }
}

try {
  const frames = framesToMake(process.argv[2]);
  if (frames.length === 0) console.log('Every kept frame there is a fixture already.');
  for (const [index, frame] of frames.entries()) {
    if ((await makeFrame(frame, index + 1, frames.length)) === 'quit') break;
  }
  console.log('\nDone. Run npm test and npm run test:ocr to see how the readers do on them.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  rl.close();
}
