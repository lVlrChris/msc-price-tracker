import type { CaptureFrame } from '../shared/types'

// Chromium-only constraint for capturing a specific window. It isn't part of the
// web standard, so TypeScript's DOM types don't know about it.
type DesktopCaptureConstraints = {
  audio: false
  video: { mandatory: { chromeMediaSource: 'desktop'; chromeMediaSourceId: string } }
}

export type CaptureStream = {
  grab: () => Promise<CaptureFrame>
  // When the window last sent a new frame. A minimised window stops sending them.
  lastFrameAt: () => number
  close: () => void
}

// A window that hasn't shown a single frame by now (e.g. minimised at the start) won't.
const FIRST_FRAME_TIMEOUT_MS = 5000

// Opens a live video stream of one window. Grabbing frames from an open stream is
// fast; opening the stream is the slow part, so scan mode keeps it open.
export async function openCapture(sourceId: string): Promise<CaptureStream> {
  const constraints: DesktopCaptureConstraints = {
    audio: false,
    video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId } },
  }
  const stream = await navigator.mediaDevices.getUserMedia(constraints as MediaStreamConstraints)
  const track = stream.getVideoTracks()[0]

  const video = document.createElement('video')
  video.srcObject = stream
  video.muted = true
  await video.play()

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!

  // Note the time of every new frame the window sends.
  let lastFrameAt = Date.now()
  let closed = false
  const watchFrames = () => {
    if (closed) return
    video.requestVideoFrameCallback(() => {
      lastFrameAt = Date.now()
      watchFrames()
    })
  }
  watchFrames()

  return {
    async grab() {
      if (track.readyState === 'ended') {
        throw new Error('The captured window was closed.')
      }
      // Only the very first grab waits for a frame; after that the video always
      // holds the latest one. (Waiting for a *new* frame could hang when nothing moves.)
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error('The window shows nothing. Is it minimised?')),
            FIRST_FRAME_TIMEOUT_MS,
          )
          video.requestVideoFrameCallback(() => {
            clearTimeout(timer)
            resolve()
          })
        })
      }
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0)
      return {
        sourceId,
        width: canvas.width,
        height: canvas.height,
        capturedAt: new Date(),
        image: canvas.toDataURL('image/png'),
      }
    },
    lastFrameAt: () => lastFrameAt,
    close() {
      closed = true
      // Stopping the tracks ends the capture; otherwise Windows keeps recording the window.
      stream.getTracks().forEach((t) => t.stop())
    },
  }
}

export async function captureFrame(sourceId: string): Promise<CaptureFrame> {
  const capture = await openCapture(sourceId)
  try {
    return await capture.grab()
  } finally {
    capture.close()
  }
}
