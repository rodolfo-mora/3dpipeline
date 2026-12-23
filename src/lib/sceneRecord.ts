import { GIFEncoder, applyPalette, quantize } from 'gifenc'
import { GIF_FPS, RECORD_FPS } from './constants'
import type { ExportFormat, ExportQuality } from '../types/pipeline'

export const REGULAR_RECORD_BITRATE = 2_500_000
export const HIGH_RECORD_BITRATE = 16_000_000
export const HIGHEST_RECORD_BITRATE = 32_000_000
export const HIGH_RESOLUTION_SCALE = 2
export const HIGHEST_RESOLUTION_SCALE = 3

export class RecordingAbortedError extends Error {
  constructor() {
    super('Recording aborted.')
    this.name = 'RecordingAbortedError'
  }
}

export function isRecordingAborted(error: unknown): boolean {
  return error instanceof Error && error.name === 'RecordingAbortedError'
}

export function throwIfRecordingAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new RecordingAbortedError()
}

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

export function recordFilename(
  quality: ExportQuality,
  duration: number,
  format: ExportFormat = 'webm',
  animation = false,
): string {
  const qualitySuffix = quality === 'regular' ? '' : `-${quality}`
  const kind = animation ? '-animation' : ''
  return `pipeline-3d${qualitySuffix}${kind}-${Math.max(1, Math.round(duration))}s.${format}`
}

export function imageFilename(quality: ExportQuality): string {
  const qualitySuffix = quality === 'regular' ? '' : `-${quality}`
  return `pipeline-3d${qualitySuffix}.png`
}

function gifMaxEdge(quality: ExportQuality): number {
  if (quality === 'highest') return 1600
  if (quality === 'high') return 1280
  return 960
}

function gifFrameSize(width: number, height: number, quality: ExportQuality): { width: number; height: number } {
  const longest = Math.max(width, height)
  const maxEdge = gifMaxEdge(quality)
  if (longest <= maxEdge) return { width, height }
  const scale = maxEdge / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function waitForRecording(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new RecordingAbortedError())
      return
    }
    const timeoutId = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      window.clearTimeout(timeoutId)
      reject(new RecordingAbortedError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function captureGifFrame(
  source: HTMLCanvasElement,
  width: number,
  height: number,
  scratch: HTMLCanvasElement,
): ImageData {
  if (source.width === width && source.height === height) {
    const context = source.getContext('2d')
    if (!context) throw new Error('GIF export needs a 2D canvas.')
    return context.getImageData(0, 0, width, height)
  }
  scratch.width = width
  scratch.height = height
  const context = scratch.getContext('2d')
  if (!context) throw new Error('GIF export needs a 2D canvas.')
  context.drawImage(source, 0, 0, width, height)
  return context.getImageData(0, 0, width, height)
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

export function exportCanvasPng(canvas: HTMLCanvasElement, quality: ExportQuality): Promise<string> {
  return new Promise((resolve, reject) => {
    if (canvas.width <= 0 || canvas.height <= 0) {
      reject(new Error('Scene canvas is not ready to export.'))
      return
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not export the canvas image.'))
        return
      }
      const filename = imageFilename(quality)
      downloadBlob(blob, filename)
      resolve(filename)
    }, 'image/png')
  })
}

export function recordCanvasVideo(
  canvas: HTMLCanvasElement,
  quality: ExportQuality,
  duration: number,
  signal?: AbortSignal,
  animation = false,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new RecordingAbortedError())
      return
    }
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      reject(new Error('Canvas recording is not supported in this browser.'))
      return
    }

    const settings = exportQualitySettings(quality)
    const filename = recordFilename(quality, duration, 'webm', animation)
    const mimeType = pickRecorderMime()
    const stream = canvas.captureStream(RECORD_FPS)
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: settings.videoBitsPerSecond })
      : new MediaRecorder(stream, { videoBitsPerSecond: settings.videoBitsPerSecond })
    const chunks: Blob[] = []
    let settled = false
    let timeoutId = 0

    const stopTracks = () => {
      stream.getTracks().forEach((track) => track.stop())
    }

    const settleReject = (error: Error) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeoutId)
      signal?.removeEventListener('abort', onAbort)
      stopTracks()
      reject(error)
    }

    const onAbort = () => {
      window.clearTimeout(timeoutId)
      if (recorder.state !== 'inactive') {
        recorder.stop()
        return
      }
      settleReject(new RecordingAbortedError())
    }

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onerror = () => {
      settleReject(new Error('Recording failed.'))
    }
    recorder.onstop = () => {
      stopTracks()
      signal?.removeEventListener('abort', onAbort)
      window.clearTimeout(timeoutId)
      if (settled) return
      settled = true
      if (signal?.aborted) {
        reject(new RecordingAbortedError())
        return
      }
      const blob = new Blob(chunks, { type: mimeType ?? 'video/webm' })
      downloadBlob(blob, filename)
      resolve(filename)
    }

    signal?.addEventListener('abort', onAbort, { once: true })
    recorder.start()
    timeoutId = window.setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop()
    }, duration * 1000)
  })
}

export async function recordCanvasGif(
  canvas: HTMLCanvasElement,
  quality: ExportQuality,
  duration: number,
  signal?: AbortSignal,
  animation = false,
): Promise<string> {
  throwIfRecordingAborted(signal)
  if (canvas.width <= 0 || canvas.height <= 0) {
    throw new Error('Scene canvas is not ready to record.')
  }

  const filename = recordFilename(quality, duration, 'gif', animation)
  const frameSize = gifFrameSize(canvas.width, canvas.height, quality)
  const scratch = document.createElement('canvas')
  const encoder = GIFEncoder()
  const frameCount = Math.max(1, Math.round(duration * GIF_FPS))
  const delay = 1000 / GIF_FPS
  const started = performance.now()

  for (let frame = 0; frame < frameCount; frame += 1) {
    throwIfRecordingAborted(signal)
    const due = started + frame * delay
    const remaining = due - performance.now()
    if (remaining > 0) await waitForRecording(remaining, signal)
    throwIfRecordingAborted(signal)

    const image = captureGifFrame(canvas, frameSize.width, frameSize.height, scratch)
    const palette = quantize(image.data, 256)
    const index = applyPalette(image.data, palette)
    encoder.writeFrame(index, frameSize.width, frameSize.height, {
      palette,
      delay,
      repeat: 0,
    })
    await waitForRecording(0, signal)
  }

  throwIfRecordingAborted(signal)
  encoder.finish()
  const bytes = encoder.bytes()
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  downloadBlob(new Blob([copy], { type: 'image/gif' }), filename)
  return filename
}
