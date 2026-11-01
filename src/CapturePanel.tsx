import { useEffect, useRef, useState } from 'react'
import type {
  CaptureFrame,
  CaptureSource,
  Region,
  SavedShop,
  ShopMatch,
  ShopReading,
  ScanSession,
  ShopTemplate,
} from '../shared/types'
import { captureFrame, openCapture, type CaptureStream } from './capture'
import { cropImage } from './image'
import { RegionSelector, type Box } from './RegionSelector'
import { findShop, makeShopTemplate, MATCH_THRESHOLD } from './template-match'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

type DrawTarget = 'shop' | 'anchor'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

type DetectResult = { shopImage: string | null; saved: SavedShop | null }
type ScanStats = { captures: number; shopCaptures: number; rowsSaved: number }

export function CapturePanel() {
  const [windows, setWindows] = useState<CaptureSource[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [frame, setFrame] = useState<CaptureFrame | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Calibration: you draw these two once, then they become a template.
  const [drawTarget, setDrawTarget] = useState<DrawTarget>('shop')
  const [shopArea, setShopArea] = useState<Region | null>(null)
  const [anchorArea, setAnchorArea] = useState<Region | null>(null)
  const [template, setTemplate] = useState<ShopTemplate | null>(() => {
    const saved = localStorage.getItem('shopTemplate')
    const parsed = saved ? JSON.parse(saved) : null
    // Templates saved before row reading existed lack layoutOrigin: calibrate again.
    return parsed?.layoutOrigin ? parsed : null
  })

  // Detection result for the current frame.
  const [match, setMatch] = useState<ShopMatch | null>(null)
  const [crop, setCrop] = useState<string | null>(null)
  const [reading, setReading] = useState<ShopReading | null>(null)
  const [saved, setSaved] = useState<SavedShop | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  // Scan mode.
  const [scanning, setScanning] = useState(false)
  const [stats, setStats] = useState<ScanStats | null>(null)
  const [sessionId, setSessionId] = useState<number | null>(null)
  // The scan loop is one long-running async function, and a function only ever sees
  // the state from the render it was created in. So the loop checks this ref, which
  // always holds the current value, to know when to stop.
  const scanningRef = useRef(false)
  const streamRef = useRef<CaptureStream | null>(null)
  const [intervalText, setIntervalText] = useState('2')
  const intervalRef = useRef(2000)

  // If the panel disappears mid-scan, stop the loop and release the window.
  useEffect(() => {
    return () => {
      scanningRef.current = false
      streamRef.current?.close()
    }
  }, [])

  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    try {
      await task()
      setError(null)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  // One scan tick: find the shop, read it and save what's new to the running session.
  const detect = async (
    target: CaptureFrame,
    shopTemplate: ShopTemplate,
    previousShopImage: string | null,
    sessionId: number,
  ): Promise<DetectResult> => {
    const result = await findShop(target.image, shopTemplate)
    setMatch(result)
    if (result.score < MATCH_THRESHOLD) {
      setCrop(null)
      setReading(null)
      setSaved(null)
      setSaveError(null)
      return { shopImage: null, saved: null }
    }
    const shopImage = await cropImage(target.image, result.region)
    // Exactly the same pixels as last time: nothing new to read (saves ~1 s of OCR).
    if (shopImage === previousShopImage) return { shopImage, saved: null }

    setCrop(shopImage)
    const newReading = await window.shellApi.readShop(target.image, result.layoutOrigin)
    setReading(newReading)
    if (newReading.rows.length === 0) return { shopImage, saved: null }

    // Duplicates within a shop visit are skipped in the main process.
    // A failed save shouldn't hide the prices that were read.
    try {
      const savedShop = await window.shellApi.saveShop({
        sessionId,
        capturedAt: target.capturedAt,
        shopTitle: newReading.title,
        sellerName: newReading.seller,
        shopImage,
        rows: newReading.rows,
        tooltip: newReading.tooltip,
      })
      setSaved(savedShop)
      setSaveError(null)
      return { shopImage, saved: savedShop }
    } catch (err) {
      setSaveError(errorText(err))
      return { shopImage, saved: null }
    }
  }

  const startScan = async () => {
    if (!selectedId || !template || scanningRef.current) return
    const shopTemplate = template
    let stream: CaptureStream
    try {
      stream = await openCapture(selectedId)
    } catch (err) {
      setError(errorText(err))
      return
    }

    // One scan is one session: it opens here and closes in the `finally` below.
    let session: ScanSession
    try {
      const windowName = windows.find((w) => w.id === selectedId)?.name ?? null
      session = await window.shellApi.startSession(windowName)
    } catch (err) {
      stream.close()
      setError(`Can't start a session: ${errorText(err)}`)
      return
    }

    streamRef.current = stream
    scanningRef.current = true
    setScanning(true)
    setSessionId(session.id)
    setError(null)
    setStats({ captures: 0, shopCaptures: 0, rowsSaved: 0 })

    let previousShopImage: string | null = null
    try {
      // A loop that waits *after* each capture, unlike setInterval, can never start a
      // new capture while the previous one is still being read.
      while (scanningRef.current) {
        const newFrame = await stream.grab()
        setFrame(newFrame)
        const result = await detect(newFrame, shopTemplate, previousShopImage, session.id)
        previousShopImage = result.shopImage
        // Functional update: build on the latest stats, not on the copy this
        // function saw when it started.
        setStats((s) =>
          s
            ? {
                captures: s.captures + 1,
                shopCaptures: s.shopCaptures + (result.shopImage ? 1 : 0),
                rowsSaved: s.rowsSaved + (result.saved?.savedRows ?? 0),
              }
            : s,
        )
        await sleep(intervalRef.current)
      }
    } catch (err) {
      setError(errorText(err))
    } finally {
      // Runs however the loop ended (Stop, an error, the window closing), so the
      // session never stays open behind a stopped scan.
      stream.close()
      streamRef.current = null
      scanningRef.current = false
      setScanning(false)
      setSessionId(null)
      await window.shellApi.endSession(session.id).catch((err) => setError(errorText(err)))
    }
  }

  // Takes effect after the current capture finishes.
  const stopScan = () => {
    scanningRef.current = false
  }

  const findWindows = () =>
    run(async () => {
      setWindows(await window.shellApi.listWindows())
    })

  // Grabs one frame to calibrate on. Nothing is read or saved: only a scan records prices.
  // With a template already saved, it also shows whether the shop is found in this frame.
  const calibrate = () =>
    run(async () => {
      if (!selectedId) return
      const newFrame = await captureFrame(selectedId)
      setFrame(newFrame)
      setDrawTarget('shop')
      setShopArea(null)
      setAnchorArea(null)
      setCrop(null)
      setReading(null)
      setSaved(null)
      setSaveError(null)
      setMatch(template ? await findShop(newFrame.image, template) : null)
    })

  const saveTemplate = () =>
    run(async () => {
      if (!frame || !shopArea || !anchorArea) return
      const newTemplate = await makeShopTemplate(frame.image, shopArea, anchorArea)
      setTemplate(newTemplate)
      localStorage.setItem('shopTemplate', JSON.stringify(newTemplate))
      setShopArea(null)
      setAnchorArea(null)
      // Test the new template on the same frame, so you see it works before scanning.
      setMatch(await findShop(frame.image, newTemplate))
    })

  const onDraw = (region: Region) => {
    if (drawTarget === 'shop') {
      setShopArea(region)
      setDrawTarget('anchor')
    } else {
      setAnchorArea(region)
    }
  }

  const boxes: Box[] = []
  if (shopArea) boxes.push({ region: shopArea, className: 'region-box' })
  if (anchorArea) boxes.push({ region: anchorArea, className: 'region-box anchor' })
  if (match && match.score >= MATCH_THRESHOLD) {
    boxes.push({ region: match.region, className: 'region-box match' })
  }

  return (
    <section className="panel">
      <h2>Window capture</h2>
      <div className="row">
        <button onClick={findWindows} disabled={busy}>
          Find windows
        </button>
        <button onClick={calibrate} disabled={busy || scanning || !selectedId}>
          {template ? 'Recalibrate' : 'Calibrate'}
        </button>
        {scanning ? (
          <button className="active" onClick={stopScan}>
            Stop scanning
          </button>
        ) : (
          <><button onClick={startScan} disabled={busy || !selectedId || !template}>
            Start scanning
          </button>
          <input
            // A text input keeps half-typed numbers like "0." as you type them; a number
            // input reports those as "" and React would reset the box to 0.
            type="text"
            inputMode="decimal"
            value={intervalText}
            onChange={(e) => {
              setIntervalText(e.target.value)
              const seconds = Number(e.target.value.replace(',', '.'))
              // Below ~0.2 s the loop would keep a CPU core busy and could make the game stutter.
              if (seconds >= 0.2) intervalRef.current = seconds * 1000
            }}
            disabled={busy || scanning}
            style={{ width: '4rem', flex: 'none' }}
          />{' '}
          <span>Scan interval (s)</span>
          </>
        )}
      </div>
      {!template ? <p>Open a shop in the game, pick its window and press Calibrate before you can scan.</p> : null}
      {stats ? (
        <p>
          {scanning ? `Scanning (session ${sessionId}) every ${intervalText} s: ` : 'Last scan: '}
          {stats.captures} captures, a shop in {stats.shopCaptures}, {stats.rowsSaved} new rows
          saved
        </p>
      ) : null}
      {error ? <p className="error">{error}</p> : null}

      <div className="window-grid">
        {windows.map((source) => (
          <button
            key={source.id}
            className={source.id === selectedId ? 'window-card selected' : 'window-card'}
            onClick={() => setSelectedId(source.id)}
          >
            <img src={source.thumbnail} alt="" />
            <span>{source.name}</span>
          </button>
        ))}
      </div>

      {frame ? (
        <>
          <div className="row calibrate" hidden={scanning}>
            <span>Calibrate:</span>
            <button
              className={drawTarget === 'shop' ? 'active' : ''}
              onClick={() => setDrawTarget('shop')}
            >
              1. Draw shop window
            </button>
            <button
              className={drawTarget === 'anchor' ? 'active' : ''}
              onClick={() => setDrawTarget('anchor')}
            >
              2. Draw anchor
            </button>
            <button onClick={saveTemplate} disabled={busy || !shopArea || !anchorArea}>
              3. Save template
            </button>
          </div>
          <figure className="capture">
            <RegionSelector frame={frame} boxes={boxes} onDraw={onDraw} />
            <figcaption>
              {frame.width}×{frame.height} px, captured {frame.capturedAt.toLocaleTimeString()}.
              {scanning ? null : ' Draw around the whole shop window, then around a part of it that never changes (e.g. the BUY ITEM / LEAVE STORE buttons), then save.'}
            </figcaption>
          </figure>
        </>
      ) : null}

      {match ? (
        match.score >= MATCH_THRESHOLD ? (
          <p className="success">Shop found (match score {match.score.toFixed(3)})</p>
        ) : (
          <p>No shop in this frame (best score {match.score.toFixed(3)})</p>
        )
      ) : null}

      {reading ? (
        <p>
          Shop <strong>{reading.title || '(no title read)'}</strong> by{' '}
          <strong>{reading.seller || '(no seller read)'}</strong>
        </p>
      ) : null}

      {reading && reading.coveredSlots.length > 0 ? (
        <p>
          Row {reading.coveredSlots.map((slot) => slot + 1).join(', ')} hidden by a tooltip or the
          cursor: skipped, read on a later capture.
        </p>
      ) : null}

      {reading ? (
        reading.rows.length === 0 ? (
          reading.coveredSlots.length === 0 ? <p>The shop is empty.</p> : null
        ) : (
          <table>
            <thead>
              <tr>
                <th>Slot</th>
                <th>Item</th>
                <th>Bundle</th>
                <th>Price (mesos)</th>
                <th>OCR confidence</th>
                <th>Row Truncated</th>
                <th>Sold out</th>
              </tr>
            </thead>
            <tbody>
              {reading.rows.map((row) => (
                <tr key={row.slot} className={row.soldOut ? 'sold-out' : undefined}>
                  <td>{row.slot + 1}</td>
                  <td>{row.name}</td>
                  <td>{row.bundle ?? '-'}</td>
                  <td className={row.price === null ? 'error' : undefined}>
                    {row.price?.toLocaleString() ?? `unreadable: "${row.rawPrice}"`}
                  </td>
                  <td>{row.confidence}</td>
                  <td>{row.truncated ? 'Yes' : 'No'}</td>
                  <td>{row.soldOut ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : null}

      {saved ? (
        <p className="success">
          Saved {saved.savedRows} new {saved.savedRows === 1 ? 'row' : 'rows'}
          {saved.skippedRows > 0 ? `, skipped ${saved.skippedRows} already recorded` : ''} (
          {saved.newVisit ? 'new shop visit' : 'same shop visit'} #{saved.visitId}, session{' '}
          {saved.sessionId})
        </p>
      ) : null}
      {saveError ? <p className="error">Not saved: {saveError}</p> : null}

      {crop ? (
        <figure className="capture">
          <img src={crop} alt="Detected shop window" />
        </figure>
      ) : null}
    </section>
  )
}
