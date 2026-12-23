import { Download, FolderOpen, RotateCcw, Video } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { parsePipelineJson } from '../lib/validation'
import { usePipelineStore } from '../store/usePipelineStore'
import type { PipelineSceneHandle } from './PipelineScene3D'

interface ExportPanelProps {
  sceneRef: RefObject<PipelineSceneHandle | null>
}

const panelButton =
  'inline-flex w-full items-center gap-1.5 rounded-[5px] border border-[var(--theme-border)] bg-transparent px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)] disabled:opacity-60'

export function ExportPanel({ sceneRef }: ExportPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [recording, setRecording] = useState(false)
  const exportQuality = usePipelineStore((state) => state.exportQuality)
  const recordDuration = usePipelineStore((state) => state.recordDuration)
  const setExportQuality = usePipelineStore((state) => state.setExportQuality)
  const setRecordDuration = usePipelineStore((state) => state.setRecordDuration)
  const resetToPreset = usePipelineStore((state) => state.resetToPreset)
  const importSnapshot = usePipelineStore((state) => state.importSnapshot)
  const exportSnapshot = usePipelineStore((state) => state.exportSnapshot)
  const setToast = usePipelineStore((state) => state.setToast)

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

  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      importSnapshot(parsePipelineJson(text))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not import JSON.'
      setToast(message)
    }
  }

  const record = async () => {
    if (recording) return
    const handle = sceneRef.current
    if (!handle) {
      setToast('Scene canvas is not ready to record.')
      return
    }
    setRecording(true)
    const qualityLabel = exportQuality === 'regular' ? '' : ` ${exportQuality}`
    setToast(`Recording ${recordDuration}s${qualityLabel} WebM…`)
    try {
      const filename = await handle.recordScene(exportQuality, recordDuration)
      setToast(`Downloaded ${filename}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Recording failed.'
      setToast(message)
    } finally {
      setRecording(false)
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
              title={`Record a ${duration}-second WebM`}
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
        disabled={recording}
        className={panelButton}
        title={`Record the current scene for ${recordDuration} seconds`}
      >
        <Video size={12} />
        {recording ? 'Recording…' : `Record ${recordDuration}s`}
      </button>
      <button type="button" onClick={resetToPreset} className={panelButton} title="Restore the default Observability Pipeline">
        <RotateCcw size={12} />
        Reset
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />
    </div>
  )
}
