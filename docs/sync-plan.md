# Plan: sync between devices

Written 2026-12-19. All six steps built 2026-12-20.

## The idea

You play another game on the PC and set up your shop in MapleStory on the laptop. The laptop needs
the prices you scanned and the shop list you made on the PC, and what you change on one should show
up on the other.

**Local-first sync:** each device keeps its own full database, as now, and works without a
connection. A small web service on the homelab passes changes between them.

Sync is off until you turn it on. Anyone else who installs the app notices nothing.

## An example

1. On the laptop you set a price on your shop list. It's saved in the laptop's database at once.
2. The app notes "shop list, this item, changed at 20:14" in a small table, as
   something still to send.
3. Seconds later it sends that line to the server, which stores it as change 4,812.
4. The PC asks "anything after 4,811?", gets the line, and saves it in its own database.

Without a connection, step 3 waits. What's waiting is sent once the server answers again.

## Choices

| Choice                         | Picked                                      | Instead of                    | Why                                                                                                                           |
| ------------------------------ | ------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Where the data lives           | On every device, synced                     | One shared Postgres           | Works offline, and one device's app version or running scan can't disturb the other. Costs a service and the sync code        |
| Who you are                    | Pairing devices with a code                 | Accounts with a password      | Nothing to remember, no email, no password resets. Accounts can be added on top later                                         |
| How changes are noticed        | Database triggers                           | A line in every save function | Around 20 places save synced data, in two styles; a forgotten one would silently not sync. Measured: under 1 ms more per save |
| What is sent                   | Whole documents (a shop visit, a list line) | Single table rows             | A document arrives complete, so a price can never arrive before the shop it belongs to                                        |
| When both changed it           | The latest change wins                      | Asking you, or merging        | One person, two devices: a clash is rare, and the latest is nearly always what you meant                                      |
| The server's storage           | SQLite, one file                            | Postgres                      | About 4,000 documents and one program using them. No second container, password or major upgrades                             |
| Where the service's code lives | `server/` in this repo                      | Its own repo                  | The app and the server share the document types, so a change to both is one pull request                                      |

A **trigger** is code the database runs by itself whenever a table changes.

Ready-made sync tools exist (ElectricSQL, PowerSync). They add a Postgres server and a sync service
to run, and sending changes is still partly yours to build. For a few kinds of small documents
that's more to run than to write.

## What syncs

Counted on a copy of the PC's database, 2026-12-19.

| Kind            | One document is                                                  | Now                           | Sent                              |
| --------------- | ---------------------------------------------------------------- | ----------------------------- | --------------------------------- |
| `visit`         | A shop visit, its snapshots and prices, and which scan it was in | 3,433 visits, 37,882 prices   | When its scan has ended           |
| `price-fix`     | One correction of a price, or leaving it out (2027-01-01)        | New                           | When made                         |
| `inventory-tab` | One tab with all its slots                                       | 5 tabs, 130 slots             | When read                         |
| `shop-list`     | One line of My shop                                              | 6                             | When changed                      |
| `watchlist`     | One watched item                                                 | 4                             | When changed                      |
| `craft-plan`    | The whole craft list, with what you craft yourself               | 5 "craft it yourself" choices | When changed                      |
| `training`      | One session: EXP readings, loot, items used                      | 67 sessions, 17,181 readings  | 10 minutes after its last reading |

All of it is about 11 MB, so the first upload is small.

**Not synced:**

- Items, maps and recipes: each device downloads them from maplestory.io itself.
- Calibration, theme, sounds and window positions: they belong to the device.
- Captures (1.9 GB), scan timings and the icon cache.
- Scans that saw no shop (99 of 193). They hold nothing, so the laptop's Sessions list is shorter.

Details that matter:

- **A running scan stays private** until you press End. So the other device can't close it as a
  leftover at startup (`closeStaleSessions`). The cost: its prices arrive after End, not during.
  After a crash, the next start ends the scan, and then it's sent.
- **Training waits 10 minutes** because a session is saved again on every reading, and can be
  carried on for 5 minutes (`AWAY_GRACE_MS`). Sending sooner would send it hundreds of times, and
  the laptop could carry on the PC's session.
- **The craft plan** names a recipe by its place in the journal and by what it makes. If a device's
  list has another recipe in that place, it downloads the list again, and otherwise waits. Without
  that check, a renumbered list would quietly turn your plan into other recipes.
- **A name from a tooltip** given later sends that visit again.
- **A price fix is a document of its own** (2027-01-01, `electron/prices/price-fixes.ts`). When it
  was part of the visit, two devices that each fixed a price of the same visit before syncing kept
  only the last one's. Now a fix is a record that never changes: both arrive, and per price the latest
  correction counts, and the latest choice to leave it out. `price_records` holds the outcome, so it's
  written again when a visit arrives. The other option, merging two versions of a visit, would have
  needed to know what both changed. A fix names its price by its place in the visit, because a
  price has no ID that's the same on both devices. Fixes from before this travel inside the visit,
  as they did. A device with an older app doesn't get new fixes until it's updated.

## Global IDs

Both devices number their scans 1, 2, 3, so "scan 1001" can be two different scans. `scan_sessions`
and `shop_visits` each have a `uid`: a random ID (UUID) that never repeats anywhere, and
so does `training_sessions`. The local numbers stay, so existing queries don't change.

The other kinds already have a key that means the same on both devices: the game's item ID, or the
owner and tab. The craft plan names a recipe by profession, tier and place in the tier, because the
recipe numbers are local too.

## In the app

New tables, only used for sync:

- `sync_documents`: per document when it last changed, whether it was deleted, and whether it was
  sent. Ten edits before the next send are one line. The line stays after sending, so a document that
  arrives twice, or late, never replaces a newer one.
- `sync_state`: a row per kind that syncs, with how far this device has read. No rows: sync is off.

**The time of a change** is always later than that of the change before it. Otherwise a change made
on a laptop whose clock runs behind would lose from the older one it was made after.

**Triggers** on the synced tables (`drizzle/0027_sync.sql`, `0029_sync_rest.sql`, `0031_price_fixes.sql`) keep `sync_documents`. They stay quiet
when:

- sync is off;
- the change came from the other device, otherwise it would bounce back and forth;
- the app matches names to items or maps again at startup (`rematchNames`, `rematchTrainingMaps`).
  Each device works that out itself. Sending it would upload thousands of visits after a change
  to the matching rules.

**The sync loop** (`electron/sync/sync.ts`) runs in the main process: within 2 seconds of a change, and
every 10 seconds otherwise. Without an answer it waits longer each time, up to a minute. It starts once
the items are imported, because prices and lists point at items. It reads first and then sends, so a
device that joins knows what the others have before it decides what only it has.

Each document is checked (`checks.ts`) and saved in a transaction of its own, so a crash can't leave
half a visit, and the app's own questions get their turn in between. How far it has read is saved per
page. After a crash that page comes again, and what's already saved is skipped.

**A batch** is 50 documents, or fewer once it passes 4 MB: the service takes 16 MB at once, and a long
training session can be close to 1 MB.

**A kind added in an update** starts by itself on devices that are paired already. Update the device
with the data you want to keep first: where both have the same thing, the first to send it wins.

**Closing the app** sends what still waits, for 3 seconds at most. Otherwise the shops you scanned right
before closing would only reach the laptop the next time the PC's app runs.

**Deleting** a line sends "deleted" as the change. Without that, the other device would still have
the line and bring it back.

**Open windows** hear that data arrived and load it again. That's
Prices, Watchlist, Inventory, Crafting, Sessions and the game panel's selling view. A visit that
arrives again is saved anew, so its prices get new local numbers: an open listing has to load again.

**An item the device doesn't know** (added to the game after its download): `applyDocument`
saves nothing and says which items, maps or recipes are missing. The loop then downloads the list again, at
most once an hour, and retries. If it's still missing, that kind waits and Settings says so. Saving it without its item would lose the item everywhere, once this device sends the
document back.

## The service

Node and TypeScript with Hono, a small web framework, and the SQLite that's built into Node. Requests
are checked with Zod, which describes the shape of data and refuses anything else. It's a package of
its own in `server/`, so none of this ends up in the app.

**It doesn't look inside documents.** It checks which document it is, its format and when it changed;
the rest is between the devices. So a new app version can sync something new without a new service. The
app checks what it receives itself.

| Request                      | Does                                                                        |
| ---------------------------- | --------------------------------------------------------------------------- |
| `POST /v1/spaces`            | First device: needs the setup code, makes your **space** (all your data)    |
| `POST /v1/pair-codes`        | A paired device asks for a code: 8 characters, valid 10 minutes, works once |
| `POST /v1/pair`              | A new device trades the code for its own key                                |
| `POST /v1/push`              | Send documents                                                              |
| `GET /v1/changes`            | Documents of one kind after a change number                                 |
| `GET` / `DELETE /v1/devices` | List devices, or remove one                                                 |
| `GET /healthz`               | For Kubernetes: is it running                                               |

- It keeps the latest version of each document, not a history.
- **Change numbers** are given out one write at a time, so a device reading along never misses one.
- **An older change that arrives late** (the laptop was offline) is refused when the server has a
  newer version, going by when the change was made. A clock that runs ahead doesn't win forever:
  any change made after receiving its document counts as later, whatever the clocks say.

### Keys

- The **setup code** is a secret on the server, so not everyone on the network can make a space.
- Each device has its own key. The server stores only a hash: a fingerprint that can be checked but not
  turned back into the key.
- On the device, the key is encrypted by Windows (Electron's `safeStorage`), in `sync.json` beside the
  database and not in it. So a copied database doesn't sync by accident, which keeps test instances
  apart.
- After 10 wrong codes in 10 minutes, nobody can pair for a while. Paired devices notice nothing.
- Removing the last device deletes the data on the server, since nobody could reach it anymore.

## Different app versions

Each app updates only its own database, so the two may differ. That happens easily: the PC runs the
dev version, which can be ahead of the last release, and the laptop runs the installed one.

Each kind of document has a **format number**, raised when its shape changes. A device that receives
a newer format than it knows stops syncing that kind only, and says "Update the app on this device to
sync training". Prices and lists carry on. After the update it continues where it stopped.

It must not carry on with the parts it knows: it would send the document back without the new fields,
and delete them everywhere. The service guards this too: it answers `newer-format` instead of replacing
a document with an older format.

## Your existing data

1. Back up the PC's database folder, with the app closed.
2. Turn sync on on the PC with the server's address and the setup code. Every document is sent, in
   batches.
3. Pair the laptop. It **downloads first**, then sends only what the server doesn't have, so a nearly
   empty laptop can't overwrite your lists.
4. Compare: the number of documents per kind and prices per item on both devices, and some item cards
   side by side.

Nothing is removed from the PC. Don't copy the database folder to the laptop by hand first: the same
scans would get different `uid`s there, and everything would be in twice.

## On the homelab

Through the homelab's GitOps repo, like the other apps there (GitOps: the cluster follows what's
in Git). One pull request there with:

- a chart: one container, a 1 GB iSCSI volume, a service and an ingress with a certificate. Not NFS:
  SQLite's file locking is unreliable on it, as Grafana showed there;
- the setup code as an encrypted secret;
- snapshots every 6 hours, as the other apps have: the same snapshot job a second time, for this
  namespace;
- an uptime check with the existing alerts.

GitHub Actions builds the image from `server/` and publishes it to GitHub's own registry, ghcr.io,
with the token each run gets, so there's no extra account or password. The image is public, so the
cluster needs no secret to download it. It holds only the service's code: the setup code stays in the
encrypted secret. A new package starts private, so after the first publish you set it to public once, in
its settings on GitHub.

**It's reachable like the other apps there**, so assume it can be reached from the internet. This plan first
said home network only, but that would have needed an entrance and a DNS record of its own. Only
`/healthz` answers without a device key or a code, and wrong codes are slowed down.

**Losing the server loses nothing lasting:** every device has all the data. A new server has
another ID, so the devices notice, send everything again and start reading from the beginning. A server
put back from a snapshot still has its old ID, but the first device that has seen a later change number
gives it away: the service then takes a new ID itself.

## In Settings

A Sync section, designed with the impeccable skill:

- **Off:** Set up first device (address and setup code), or Join with a code. Where both devices have
  the same thing when one joins, the shared one wins. What only the joining device has is added.
- **On:** when it last synced, how much is waiting, your devices, Pair another device, Remove, Turn off.
- **Turned off:** the device keeps its data. Turned on again, it starts like a new device, because
  changes made in between weren't noted.
- **Not paired anymore**, when the device was removed or the server is new: pair again. Changes made in
  the meantime are kept, and sent after that.

Elsewhere the app stays quiet. Being offline isn't an error; Settings just shows since when.

## Steps

Each step is its own pull request and leaves the app working.

1. **Documents, in the app.** Built 2026-12-20 (`electron/sync/`). `uid`s, triggers, and reading and
   writing the documents for shop list, inventory and visits. No network. Tests: two in-memory databases
   exchange documents and end up the same, including deletes, clashes, and the same document twice.
   On a copy of the PC's database all 3,433 visits and 37,882 prices came out the same on an empty
   one, in about 30 seconds; the migration took 0.3 seconds.
2. **The service.** Built 2026-12-20 (`server/`), with its tests and its image. A copy of the PC's
   database went through it to an empty one and came out the same, with the service killed halfway:
   9 seconds to send, 19 to receive.
3. **Sync in the app.** Built 2026-12-20: the loop, pairing and Settings. Tried with two copies of the
   app and the service on the PC, one with a copy of the real data. Afterwards both had the same 3,434
   visits and 37,892 prices, also with the service killed and started again in between. Sending
   took 10 seconds, receiving about a minute with Prices open.
4. **The homelab.** Done 2026-12-20.
5. **Your data.** Done 2026-12-20: backed up, and the PC and the laptop paired.
6. **The rest:** watchlist, craft plan and training. Built 2026-12-20. A copy of the PC's database went
   through the service to an empty one, and all 3,526 documents came out the same, with 70 training
   sessions and their 17,395 readings.

## Maybe later

- Prices during a running scan, instead of after End.
- The server telling devices about news, instead of them asking every 10 seconds.
- Reachable without the VPN, or for other people. That needs accounts, limits and a look at privacy:
  scans hold other players' character names.

## Decided, 2026-12-19

- **Prices reach the other device after End.** That's soon enough.
- **One character, the same on both devices.** Inventory is stored as "character" and "storage", so a
  second character would overwrite the first. Playing another one needs an owner of its own first.
