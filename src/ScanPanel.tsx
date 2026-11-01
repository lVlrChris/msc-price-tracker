import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { CaptureSource, MainView, SavedShop, ScanSession, ShopReading, ShopRow } from '../shared/types'
import { openCapture, type CaptureStream } from './capture'
import { formatMesos, formatMesosShort } from './format'
import { CheckIcon, CoveredIcon, StopIcon, WarningIcon } from './icons'
import { cropImage } from './image'
import { MesoGlyph } from './MesoGlyph'
import { findWindow, loadTemplate, loadWindowName } from './scan-settings'
import { findShop, MATCH_THRESHOLD } from './template-match'

// Below this OCR score a reading gets the ⚠ mark: probably worth checking.
const LOW_CONFIDENCE = 70
// Not finding a shop for this long usually means the calibration no longer fits.
const NO_MATCH_ALERT_MS = 2 * 60 * 1000
// The game animates all the time; no new frame for this long means it's minimised.
const FROZEN_MS = 10_000
// How often to look for the game window again after losing it.
const WINDOW_RETRY_MS = 3000
const MIN_INTERVAL_S = 0.2 // faster keeps a CPU core busy and can make the game stutter
const MAX_INTERVAL_S = 30
const LOG_LENGTH = 4

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

// Waits, but wakes up early when the scan is stopped, so End never waits out a long interval.
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function elapsed(from: Date, now: Date): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 1000))
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

function clock(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// What needs the user. The scan keeps going through all of these except not-calibrated.
type Problem =
  | { kind: 'no-shop' } // no shop open right now
  | { kind: 'no-match' } // no shop for minutes: calibration may be off
  | { kind: 'frozen' } // the game window stopped updating: minimised?
  | { kind: 'window-lost' } // the game window is gone; looking for it again
  | { kind: 'not-calibrated' } // can't start without setup
  | { kind: 'error'; message: string }

// Problems that mean the shop on screen is no longer what the game shows.
const STALE: Problem['kind'][] = ['no-shop', 'no-match', 'frozen', 'window-lost']

type Visit = { id: number; title: string; seller: string; newRows: number }
type LogEntry = { id: number; at: Date; text: string; tone?: 'warn' | 'error' }
type Phase = 'starting' | 'scanning' | 'stopped' | 'ending'

// What the scan loop reports to the panel (all React state setters, in the end).
type ScanUi = {
  setProblem: (problem: Problem | null) => void
  setReading: (reading: ShopReading) => void
  setSession: (session: ScanSession) => void
  setNow: (now: Date) => void
  setPhase: Dispatch<SetStateAction<Phase>>
  addLog: (text: string, tone?: LogEntry['tone']) => void
  recordSave: (saved: SavedShop, reading: ShopReading) => void
  intervalMs: () => number
}

// One scan, from finding the game window to ending the session. It lives outside the
// component: it runs for minutes or hours and only reports to the screen through `ui`.
async function runScan(stop: AbortSignal, ui: ScanUi) {
  const template = loadTemplate()
  const windowName = loadWindowName()
  if (!template) {
    ui.setProblem({ kind: 'not-calibrated' })
    ui.setPhase('stopped')
    return
  }

  let stream: CaptureStream | null = null
  let started: ScanSession | null = null
  let lost = false // the window went missing at some point; say so when it's back
  let previousShopImage: string | null = null
  let lastMatchAt = Date.now()
  let currentVisit: number | null = null
  let seenShop = false

  const loseWindow = () => {
    stream?.close()
    stream = null
    previousShopImage = null
    ui.setProblem({ kind: 'window-lost' })
    if (!lost) ui.addLog('Lost the game window', 'warn')
    lost = true
  }

  try {
    // A loop that waits *after* each capture, unlike setInterval, can never start a
    // new capture while the previous one is still being read.
    while (!stop.aborted) {
      // (Re)connect to the game window, found by its title.
      if (!stream) {
        let source: CaptureSource | null = null
        try {
          source = findWindow(await window.shellApi.listWindows(), windowName)
          if (source) stream = await openCapture(source.id)
        } catch {
          stream = null
        }
        if (!source || !stream) {
          loseWindow()
          await sleep(WINDOW_RETRY_MS, stop)
          continue
        }
        if (lost) ui.addLog('Found the game window again')
        lost = false
        ui.setProblem(null)

        // One scan is one session: it opens with the first look at the game and closes
        // in the `finally` below.
        if (!started) {
          started = await window.shellApi.startSession(source.name)
          ui.setSession(started)
          ui.setNow(new Date())
          ui.setPhase('scanning')
          ui.addLog(`Scanning ${source.name}`)
        }
      }
      const sessionId = started!.id

      let frame
      try {
        frame = await stream.grab()
      } catch {
        loseWindow()
        await sleep(WINDOW_RETRY_MS, stop)
        continue
      }

      if (Date.now() - stream.lastFrameAt() > FROZEN_MS) {
        ui.setProblem({ kind: 'frozen' })
        await sleep(ui.intervalMs(), stop)
        continue
      }

      try {
        const match = await findShop(frame.image, template)
        if (match.score < MATCH_THRESHOLD) {
          const long = Date.now() - lastMatchAt > NO_MATCH_ALERT_MS
          ui.setProblem({ kind: long ? 'no-match' : 'no-shop' })
          if (seenShop) ui.addLog('Shop closed')
          seenShop = false
        } else {
          lastMatchAt = Date.now()
          seenShop = true
          ui.setProblem(null)
          const shopImage = await cropImage(frame.image, match.region)
          // Exactly the same pixels as last time: nothing new to read (saves ~1 s of OCR).
          if (shopImage !== previousShopImage) {
            previousShopImage = shopImage
            const newReading = await window.shellApi.readShop(frame.image, match.layoutOrigin)
            ui.setReading(newReading)
            if (newReading.rows.length > 0) {
              // Duplicates within a shop visit are skipped in the main process.
              const saved = await window.shellApi.saveShop({
                sessionId,
                capturedAt: frame.capturedAt,
                shopTitle: newReading.title,
                sellerName: newReading.seller,
                shopImage,
                rows: newReading.rows,
                tooltip: newReading.tooltip,
              })
              if (saved.visitId !== currentVisit) {
                currentVisit = saved.visitId
                ui.addLog(`${saved.newVisit ? 'New shop' : 'Back at'}: ${newReading.title || 'untitled shop'}`)
              }
              ui.recordSave(saved, newReading)
            }
          }
        }
      } catch (err) {
        // One bad capture shouldn't end the scan: say so and try the next one.
        ui.setProblem({ kind: 'error', message: errorText(err) })
        ui.addLog(`Not saved: ${errorText(err)}`, 'error')
      }
      await sleep(ui.intervalMs(), stop)
    }
  } catch (err) {
    // Only starting the session gets here: without one there is nothing to save to.
    ui.setProblem({ kind: 'error', message: `Can't start a session: ${errorText(err)}` })
  } finally {
    // Runs however the loop ended, so the session never stays open behind a stopped scan.
    ;(stream as CaptureStream | null)?.close()
    if (started) await window.shellApi.endSession(started.id).catch(() => {}) // main ends it on close too
    ui.setPhase((p) => (p === 'ending' ? p : 'stopped'))
  }
}

// The scan panel: its own window beside the game (opened by Scan in the main window).
// It starts scanning as soon as it opens and ends the scan's session when you press End.
export function ScanPanel() {
  const [phase, setPhase] = useState<Phase>('starting')
  const [session, setSession] = useState<ScanSession | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [reading, setReading] = useState<ShopReading | null>(null)
  const [visit, setVisit] = useState<Visit | null>(null)
  const [totals, setTotals] = useState({ shops: 0, rows: 0 })
  const [log, setLog] = useState<LogEntry[]>([])
  const [now, setNow] = useState(() => new Date())
  const [intervalText, setIntervalText] = useState('2')
  // The interval in use: state for the screen, a ref for the running loop.
  const [interval, setIntervalSeconds] = useState(2)
  const intervalRef = useRef(2000)

  // The loop is one long-running async function; it reads refs because it only ever
  // sees the state from the render it started in. Aborting `stopRef` stops it.
  const stopRef = useRef(new AbortController())
  const loopRef = useRef<Promise<void> | null>(null)
  const logId = useRef(0)

  const addLog = (text: string, tone?: LogEntry['tone']) =>
    setLog((entries) => [{ id: ++logId.current, at: new Date(), text, tone }, ...entries].slice(0, LOG_LENGTH))

  useEffect(() => {
    document.title = 'Scanning · MapleStory Price Tracker'
  }, [])

  // The elapsed time in the header.
  useEffect(() => {
    if (phase !== 'scanning') return
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [phase])

  const recordSave = (saved: SavedShop, newReading: ShopReading) => {
    setVisit((v) => ({
      id: saved.visitId,
      title: newReading.title,
      seller: newReading.seller,
      newRows: (v?.id === saved.visitId ? v.newRows : 0) + saved.savedRows,
    }))
    setTotals((t) => ({
      shops: t.shops + (saved.newVisit ? 1 : 0),
      rows: t.rows + saved.savedRows,
    }))
    if (saved.hovered) addLog(`Row ${saved.hovered.slot + 1} is ${saved.hovered.title}`)
  }

  // Start on open. The timeout matters in development: StrictMode mounts, unmounts and
  // mounts again right away, and only the second mount's timer survives to start a scan.
  useEffect(() => {
    const stop = new AbortController()
    stopRef.current = stop
    const timer = setTimeout(() => {
      loopRef.current = runScan(stop.signal, {
        setProblem,
        setReading,
        setSession,
        setNow,
        setPhase,
        addLog,
        recordSave,
        intervalMs: () => intervalRef.current,
      })
    }, 0)
    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [])

  // Stops after the current capture, then closes the panel; `next` is what the main window shows.
  const close = async (next: MainView) => {
    setPhase('ending')
    stopRef.current.abort()
    await loopRef.current
    await window.shellApi.closeScanPanel(next)
  }

  const intervalSeconds = Number(intervalText.replace(',', '.'))
  const intervalValid = intervalSeconds >= MIN_INTERVAL_S && intervalSeconds <= MAX_INTERVAL_S

  // The save count belongs to the shop on screen only if that shop was saved (an empty
  // or fully covered shop has nothing to save).
  const visitOfReading =
    visit && reading && visit.title === reading.title && visit.seller === reading.seller ? visit : null
  const stale = problem !== null && STALE.includes(problem.kind)
  const live = phase === 'scanning' && !stale
  const status =
    phase === 'starting'
      ? problem?.kind === 'window-lost'
        ? 'Waiting for the game'
        : 'Starting…'
      : phase === 'ending'
        ? 'Ending…'
        : phase === 'stopped'
          ? 'Stopped'
          : problem?.kind === 'frozen'
            ? 'Paused'
            : problem?.kind === 'window-lost'
              ? 'Waiting for the game'
              : problem?.kind === 'no-shop' || problem?.kind === 'no-match'
                ? 'Waiting for a shop'
                : 'Scanning'

  return (
    <div className="scan-panel">
      <header className="scan-head">
        <span className={live ? 'live-dot' : 'live-dot idle'} aria-hidden="true" />
        <strong className="scan-status">{status}</strong>
        {session ? <span className="num muted-text">{elapsed(session.startedAt, now)}</span> : null}
        <button className="end" onClick={() => close('sessions')} disabled={phase === 'ending'}>
          <StopIcon size={14} /> End
        </button>
      </header>
      <p className="scan-totals num">
        {totals.shops} {totals.shops === 1 ? 'shop' : 'shops'} · {totals.rows} {totals.rows === 1 ? 'row' : 'rows'}{' '}
        saved
      </p>

      {problem ? <ProblemNote problem={problem} onClose={close} /> : null}

      {reading ? (
        <section className={stale ? 'scan-shop stale' : 'scan-shop'} aria-label={stale ? 'Last shop' : 'Current shop'}>
          <div className="shop-head">
            <h1 className="shop-title">{reading.title || 'Untitled shop'}</h1>
            <p className="shop-meta">
              <span>by {reading.seller || 'unknown seller'}</span>
              <span className="num">
                {stale
                  ? 'no longer open'
                  : `${reading.rows.length} ${reading.rows.length === 1 ? 'row' : 'rows'}` +
                    (visitOfReading ? ` · ${visitOfReading.newRows} new` : '')}
              </span>
            </p>
          </div>
          <ShopRows reading={reading} />
        </section>
      ) : phase === 'scanning' && !problem ? (
        <p className="scan-empty muted-text">Looking for a shop…</p>
      ) : null}

      <footer className="scan-foot">
        <ol className="scan-log" aria-label="Recent events" aria-live="polite">
          {log.map((entry) => (
            <li key={entry.id} className={entry.tone}>
              <time className="num">{clock(entry.at)}</time> {entry.text}
            </li>
          ))}
        </ol>
        <label className="interval">
          Look every
          <input
            // A text input keeps half-typed numbers like "0." as you type them; a number
            // input reports those as "" and React would reset the box to 0.
            type="text"
            inputMode="decimal"
            value={intervalText}
            aria-invalid={!intervalValid}
            aria-describedby="interval-range"
            onChange={(e) => {
              setIntervalText(e.target.value)
              const seconds = Number(e.target.value.replace(',', '.'))
              if (seconds >= MIN_INTERVAL_S && seconds <= MAX_INTERVAL_S) {
                intervalRef.current = seconds * 1000
                setIntervalSeconds(seconds)
              }
            }}
          />
          s
          <span id="interval-range" className={intervalValid ? 'interval-range' : 'interval-range invalid'}>
            {intervalValid ? null : `${MIN_INTERVAL_S} to ${MAX_INTERVAL_S} s; still every ${interval} s`}
          </span>
        </label>
      </footer>
    </div>
  )
}

function ProblemNote({ problem, onClose }: { problem: Problem; onClose: (next: MainView) => void }) {
  switch (problem.kind) {
    case 'no-shop':
      return (
        <div className="scan-note">
          <p>
            <strong>No shop open.</strong> Open a player shop to continue.
          </p>
        </div>
      )
    case 'no-match':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>No shop found for 2 minutes.</strong> Open a shop, or{' '}
            <button className="link" onClick={() => onClose('setup-calibrate')}>
              recalibrate
            </button>
            .
          </p>
        </div>
      )
    case 'frozen':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>Paused: the game isn't updating.</strong> Was it minimised? Scanning goes on when it's back.
          </p>
        </div>
      )
    case 'window-lost':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>Can't find the MapleStory window.</strong> Still looking; if it was renamed or closed,{' '}
            <button className="link" onClick={() => onClose('setup-window')}>
              pick the window again
            </button>
            .
          </p>
        </div>
      )
    case 'not-calibrated':
      return (
        <div className="scan-note warn">
          <WarningIcon size={18} />
          <p>
            <strong>Not calibrated yet.</strong> The tracker needs to see one shop first.{' '}
            <button className="link" onClick={() => onClose('setup-calibrate')}>
              Calibrate
            </button>
          </p>
        </div>
      )
    case 'error':
      return (
        <div className="scan-note error-note">
          <WarningIcon size={18} />
          <p>
            <strong>Something went wrong.</strong> {problem.message}
          </p>
        </div>
      )
  }
}

// A read row, or a run of neighbouring rows hidden under a tooltip.
type Line = { slot: number; row: ShopRow } | { slot: number; lastSlot: number }

// The visible rows in shop order, covered ones included, so the list matches the game.
function shopLines(reading: ShopReading): Line[] {
  const lines: Line[] = reading.rows.map((row) => ({ slot: row.slot, row }))
  for (const slot of [...reading.coveredSlots].sort((a, b) => a - b)) {
    const previous = lines.at(-1)
    if (previous && 'lastSlot' in previous && previous.lastSlot === slot - 1) previous.lastSlot = slot
    else lines.push({ slot, lastSlot: slot })
  }
  return lines.sort((a, b) => a.slot - b.slot)
}

function ShopRows({ reading }: { reading: ShopReading }) {
  const lines = shopLines(reading)
  if (lines.length === 0) return <p className="scan-empty muted-text">This shop is empty.</p>

  return (
    <ol className="scan-rows">
      {lines.map((line) => {
        if ('row' in line) return <RowLine key={line.slot} row={line.row} />
        const one = line.lastSlot === line.slot
        return (
          <li key={line.slot} className="scan-row covered">
            <span className="mark">
              <CoveredIcon size={16} />
            </span>
            <span className="row-name">
              {one
                ? `Row ${line.slot + 1} is under the tooltip`
                : `Rows ${line.slot + 1}–${line.lastSlot + 1} are under the tooltip`}
            </span>
            <span className="row-price muted-text">Move the mouse away to read {one ? 'it' : 'them'}.</span>
          </li>
        )
      })}
    </ol>
  )
}

// The world's sold mark: a violet coin with a lilac ring, as in the price chart.
function SoldCoin() {
  return (
    <svg className="meso-glyph" width={16} height={16} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="var(--violet)" />
      <circle cx="12" cy="12" r="5" fill="none" stroke="#d9ccf7" strokeWidth="1.5" />
    </svg>
  )
}

function RowLine({ row }: { row: ShopRow }) {
  const unsure = row.price === null || row.confidence < LOW_CONFIDENCE
  const stack = row.bundle !== null && row.bundle > 1
  const classes = ['scan-row', unsure ? 'unsure' : '', row.soldOut ? 'sold' : ''].filter(Boolean).join(' ')
  return (
    <li className={classes}>
      <span className="mark">
        {unsure ? <WarningIcon size={16} /> : <CheckIcon size={16} />}
        <span className="sr-only">{unsure ? 'Unsure reading:' : 'Read:'}</span>
      </span>
      <span className="row-name">
        <span className="name-text">{row.name || 'Unnamed item'}</span>
        {row.soldOut ? <span className="sold-tag">sold</span> : null}
      </span>
      <span className="row-price">
        {row.price === null ? (
          <span className="warn-text">Couldn't read “{row.rawPrice}”</span>
        ) : (
          <>
            {row.soldOut ? <SoldCoin /> : <MesoGlyph mesos={row.price} size={16} />}
            <span className="num">
              {stack ? <span className="muted-text">{row.bundle} for </span> : null}
              <span className="price">{formatMesos(row.price)}</span>
              {stack ? (
                <span className="muted-text"> · {formatMesosShort(Math.round(row.price / row.bundle!))}/ea</span>
              ) : null}
            </span>
          </>
        )}
        <span className="confidence num">
          <span className="sr-only">OCR confidence </span>
          {Math.round(row.confidence)}
        </span>
      </span>
    </li>
  )
}
