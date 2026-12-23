import { RECORD_DURATION_MS, RECORD_FPS } from './constants'
import type { ExportQuality } from '../types/pipeline'

export const REGULAR_RECORD_BITRATE = 2_500_000
export const HIGH_RECORD_BITRATE = 16_000_000
export const HIGH_RECORD_FILENAME = 'pipeline-3d-high.webm'
export const REGULAR_RECORD_FILENAME = 'pipeline-3d.webm'
export const HIGH_RESOLUTION_SCALE = 2

export function exportQualitySettings(quality: ExportQuality): {
  resolutionScale: number
  videoBitsPerSecond: number
  filename: string
} {
  if (quality === 'high') {
    return {
      resolutionScale: HIGH_RESOLUTION_SCALE,
      videoBitsPerSecond: HIGH_RECORD_BITRATE,
      filename: HIGH_RECORD_FILENAME,
    }
  }
  return {
    resolutionScale: 1,
    videoBitsPerSecond: REGULAR_RECORD_BITRATE,
    filename: REGULAR_RECORD_FILENAME,
  }
}

export function livePixelRatio(): number {
  return Math.min(window.devicePixelRatio || 1, 2)
}

export function recordPixelRatio(quality: ExportQuality): number {
  return livePixelRatio() * exportQualitySettings(quality).resolutionScale
}

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) return 'video/webm;codecs=vp9'
  if (MediaRecorder.isTypeSupported('video/webm')) return 'video/webm'
  return undefined
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function recordCanvasVideo(canvas: HTMLCanvasElement, quality: ExportQuality): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      reject(new Error('Canvas recording is not supported in this browser.'))
      return
    }

    const settings = exportQualitySettings(quality)
    const mimeType = pickRecorderMime()
    const stream = canvas.captureStream(RECORD_FPS)
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: settings.videoBitsPerSecond })
      : new MediaRecorder(stream, { videoBitsPerSecond: settings.videoBitsPerSecond })
    const chunks: Blob[] = []

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onerror = () => {
      stream.getTracks().forEach((track) => track.stop())
      reject(new Error('Recording failed.'))
    }
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      const blob = new Blob(chunks, { type: mimeType ?? 'video/webm' })
      downloadBlob(blob, settings.filename)
      resolve(settings.filename)
    }

    recorder.start()
    window.setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop()
    }, RECORD_DURATION_MS)
  })
}
