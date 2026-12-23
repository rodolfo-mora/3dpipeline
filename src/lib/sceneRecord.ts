import { RECORD_FPS } from './constants'
import type { ExportQuality, RecordDuration } from '../types/pipeline'

export const REGULAR_RECORD_BITRATE = 2_500_000
export const HIGH_RECORD_BITRATE = 16_000_000
export const HIGHEST_RECORD_BITRATE = 32_000_000
export const HIGH_RESOLUTION_SCALE = 2
export const HIGHEST_RESOLUTION_SCALE = 3

export function exportQualitySettings(quality: ExportQuality): {
  resolutionScale: number
  videoBitsPerSecond: number
} {
  if (quality === 'highest') {
    return {
      resolutionScale: HIGHEST_RESOLUTION_SCALE,
      videoBitsPerSecond: HIGHEST_RECORD_BITRATE,
    }
  }
  if (quality === 'high') {
    return {
      resolutionScale: HIGH_RESOLUTION_SCALE,
      videoBitsPerSecond: HIGH_RECORD_BITRATE,
    }
  }
  return {
    resolutionScale: 1,
    videoBitsPerSecond: REGULAR_RECORD_BITRATE,
  }
}

export function recordFilename(quality: ExportQuality, duration: RecordDuration): string {
  const qualitySuffix = quality === 'regular' ? '' : `-${quality}`
  return `pipeline-3d${qualitySuffix}-${duration}s.webm`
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

export function recordCanvasVideo(
  canvas: HTMLCanvasElement,
  quality: ExportQuality,
  duration: RecordDuration,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      reject(new Error('Canvas recording is not supported in this browser.'))
      return
    }

    const settings = exportQualitySettings(quality)
    const filename = recordFilename(quality, duration)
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
      downloadBlob(blob, filename)
      resolve(filename)
    }

    recorder.start()
    window.setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop()
    }, duration * 1000)
  })
}
