import { Camera, Clapperboard, Download, FolderOpen, Image, RotateCcw, Square, Video } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { animationDurationSeconds } from '../lib/regionAnimation'
import { isRecordingAborted } from '../lib/sceneRecord'
import { topologyToSvg } from '../lib/svgExport'
import { MAX_IMPORT_BYTES } from '../lib/constants'
import { parsePipelineJson } from '../lib/validation'
import { usePipelineStore } from '../store/usePipelineStore'
import type { ExportFormat } from '../types/pipeline'
import type { PipelineSceneHandle } from './PipelineScene3D'

interface ExportPanelProps {
  sceneRef: RefObject<PipelineSceneHandle | null>
}

const panelButton =
  'inline-flex w-full items-center gap-1.5 rounded-[5px] border border-[var(--theme-border)] bg-transparent px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)] disabled:opacity-60'

export function ExportPanel({ sceneRef }: ExportPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [recording, setRecording] = useState(false)
  const [exportingImage, setExportingImage] = useState(false)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('webm')
  const exportQuality = usePipelineStore((state) => state.exportQuality)
  const recordDuration = usePipelineStore((state) => state.recordDuration)
  const setExportQuality = usePipelineStore((state) => state.setExportQuality)
  const setRecordDuration = usePipelineStore((state) => state.setRecordDuration)
  const resetToPreset = usePipelineStore((state) => state.resetToPreset)
  const importSnapshot = usePipelineStore((state) => state.importSnapshot)
  const exportSnapshot = usePipelineStore((state) => state.exportSnapshot)
  const nodes = usePipelineStore((state) => state.nodes)
  const edges = usePipelineStore((state) => state.edges)
  const groupLabels = usePipelineStore((state) => state.groupLabels)
  const backgroundColor = usePipelineStore((state) => state.backgroundColor)
  const labelColor = usePipelineStore((state) => state.labelColor)
  const setToast = usePipelineStore((state) => state.setToast)
  const animationStops = usePipelineStore((state) => state.animationStops)
  const animationDuration = usePipelineStore((state) => state.animationDuration)
  const liveViewOrigin = usePipelineStore((state) => state.liveViewOrigin)
  const playRegionAnimation = usePipelineStore((state) => state.playRegionAnimation)
  const stopRegionAnimation = usePipelineStore((state) => state.stopRegionAnimation)

  const exportJson = () => {
    const snapshot = exportSnapshot()
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'pipeline-topology.json'
    anchor.click()
    URL.revokeObjectURL(url)
    setToast('Exported pipeline-topology.json')
  }

  const exportSvg = () => {
    const svg = topologyToSvg(nodes, edges, groupLabels, { backgroundColor, labelColor })
    const blob = new Blob([svg], { type: 'image/svg+xml' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'pipeline-topology.svg'
    anchor.click()
    URL.revokeObjectURL(url)
    setToast('Exported pipeline-topology.svg')
  }

  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      setToast('JSON file is too large. Use a file under 1 MB.')
      return
    }
    try {
      const text = await file.text()
      importSnapshot(parsePipelineJson(text))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not import JSON.'
      setToast(message)
    }
  }

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const record = async () => {
    if (recording) return
    const handle = sceneRef.current
    if (!handle) {
      setToast('Scene canvas is not ready to record.')
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setRecording(true)
    const qualityLabel = exportQuality === 'regular' ? '' : ` ${exportQuality}`
    const formatLabel = exportFormat === 'gif' ? 'GIF' : 'WebM'
    setToast(`Recording ${recordDuration}s${qualityLabel} ${formatLabel}…`)
    try {
      const filename = await handle.recordScene(
        exportQuality,
        recordDuration,
        controller.signal,
        exportFormat,
      )
      setToast(`Downloaded ${filename}`)
    } catch (error) {
      const message = isRecordingAborted(error)
        ? 'Recording aborted.'
        : error instanceof Error
          ? error.message
          : 'Recording failed.'
      setToast(message)
    } finally {
      if (abortRef.current === controller) abortRef.current = null
      setRecording(false)
    }
  }

  const abortRecording = () => {
    abortRef.current?.abort()
    stopRegionAnimation()
  }

  const recordAnimation = async () => {
    if (recording) return
    const handle = sceneRef.current
    if (!handle) {
      setToast('Scene canvas is not ready to record.')
      return
    }
    if (animationStops.length < 2) {
      setToast('Add at least two regions to record an animation.')
      return
    }
    const duration = Math.max(1, animationDurationSeconds(animationStops, liveViewOrigin, false, animationDuration))
    const controller = new AbortController()
    abortRef.current = controller
    setRecording(true)
    const qualityLabel = exportQuality === 'regular' ? '' : ` ${exportQuality}`
    const formatLabel = exportFormat === 'gif' ? 'GIF' : 'WebM'
    setToast(`Recording animation${qualityLabel} ${formatLabel}…`)
    playRegionAnimation({ loop: false })
    try {
      const filename = await handle.recordScene(
        exportQuality,
        duration,
        controller.signal,
        exportFormat,
        true,
      )
      setToast(`Downloaded ${filename}`)
    } catch (error) {
      const message = isRecordingAborted(error)
        ? 'Recording aborted.'
        : error instanceof Error
          ? error.message
          : 'Recording failed.'
      setToast(message)
    } finally {
      stopRegionAnimation()
      if (abortRef.current === controller) abortRef.current = null
      setRecording(false)
    }
  }

  const exportImage = async () => {
    if (recording || exportingImage) return
    const handle = sceneRef.current
    if (!handle) {
      setToast('Scene canvas is not ready to export.')
      return
    }
    setExportingImage(true)
    const qualityLabel = exportQuality === 'regular' ? '' : ` ${exportQuality}`
    setToast(`Exporting${qualityLabel} PNG…`)
    try {
      const filename = await handle.exportImage(exportQuality)
      setToast(`Downloaded ${filename}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Image export failed.'
      setToast(message)
    } finally {
      setExportingImage(false)
    }
  }

  return (
    <div className="space-y-3">
      <button type="button" onClick={() => fileRef.current?.click()} className={panelButton} title="Load a topology from a JSON file">
        <FolderOpen size={12} />
        Import JSON
      </button>
      <button
        type="button"
        onClick={exportJson}
        className={panelButton}
        title="Download the current topology as pipeline-topology.json"
      >
        <Download size={12} />
        Export JSON
      </button>
      <button type="button" onClick={exportSvg} className={panelButton} title="Download a 2D SVG of the current topology">
        <Download size={12} />
        Export SVG
      </button>
      <button
        type="button"
        onClick={() => void exportImage()}
        disabled={recording || exportingImage}
        className={panelButton}
        title="Download a PNG screenshot of the current camera view"
      >
        <Camera size={12} />
        {exportingImage ? 'Exporting PNG…' : 'Export PNG'}
      </button>

      <div>
        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Format</div>
        <div className="grid grid-cols-2 gap-1">
          {(
            [
              ['webm', 'Record a WebM video'],
              ['gif', 'Export an animated GIF'],
            ] as const
          ).map(([format, hint]) => (
            <button
              key={format}
              type="button"
              title={hint}
              disabled={recording || exportingImage}
              onClick={() => setExportFormat(format)}
              className={`rounded-[5px] border px-1 py-1.5 font-mono text-[10px] uppercase ${
                exportFormat === format
                  ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] text-[var(--theme-text)]'
              }`}
            >
              {format}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Quality</div>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              ['regular', 'Record at the current scene size'],
              ['high', 'Record at twice the scene resolution'],
              ['highest', 'Record at three times the scene resolution'],
            ] as const
          ).map(([quality, hint]) => (
            <button
              key={quality}
              type="button"
              title={hint}
              disabled={recording || exportingImage}
              onClick={() => setExportQuality(quality)}
              className={`rounded-[5px] border px-1 py-1.5 font-mono text-[10px] capitalize ${
                exportQuality === quality
                  ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] text-[var(--theme-text)]'
              }`}
            >
              {quality}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Length</div>
        <div className="grid grid-cols-3 gap-1">
          {([5, 10, 15] as const).map((duration) => (
            <button
              key={duration}
              type="button"
              title={`Record a ${duration}-second ${exportFormat === 'gif' ? 'GIF' : 'WebM'}`}
              disabled={recording || exportingImage}
              onClick={() => setRecordDuration(duration)}
              className={`rounded-[5px] border px-1 py-1.5 font-mono text-[10px] ${
                recordDuration === duration
                  ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] text-[var(--theme-text)]'
              }`}
            >
              {duration}s
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => void record()}
        disabled={recording || exportingImage}
        className={panelButton}
        title={
          exportFormat === 'gif'
            ? `Export the current scene as a ${recordDuration}-second GIF`
            : `Record the current scene for ${recordDuration} seconds`
        }
      >
        {exportFormat === 'gif' ? <Image size={12} /> : <Video size={12} />}
        {recording
          ? exportFormat === 'gif'
            ? 'Exporting GIF…'
            : 'Recording…'
          : exportFormat === 'gif'
            ? `Export GIF ${recordDuration}s`
            : `Record ${recordDuration}s`}
      </button>
      <button
        type="button"
        onClick={() => void recordAnimation()}
        disabled={recording || exportingImage || animationStops.length < 2}
        className={panelButton}
        title="Record the camera path across the animation regions"
      >
        <Clapperboard size={12} />
        {recording ? 'Recording…' : 'Record animation'}
      </button>
      {recording && (
        <button
          type="button"
          onClick={abortRecording}
          className={`${panelButton} border-[#F27570] text-[#F27570]`}
          title="Stop the recording and discard it"
        >
          <Square size={12} />
          Abort recording
        </button>
      )}
      <button type="button" onClick={resetToPreset} className={panelButton} title="Restore the default Observability Pipeline">
        <RotateCcw size={12} />
        Reset
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />
    </div>
  )
}
