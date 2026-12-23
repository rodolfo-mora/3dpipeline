import {
  Activity,
  AlertTriangle,
  Download,
  FolderOpen,
  Layers,
  PanelRight,
  Pause,
  Play,
  Square,
  Grid3x3,
  Box,
  RotateCcw,
  Video,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { useEpsCounter } from '../hooks/useEpsCounter'
import { MAX_SPIN_SPEED, MIN_SPIN_SPEED } from '../lib/constants'
import { listSavedPipelines, type SavedPipelineSummary } from '../lib/pipelineApi'
import { parsePipelineJson } from '../lib/validation'
import { usePipelineStore } from '../store/usePipelineStore'
import type { PipelineSceneHandle } from './PipelineScene3D'
import { TopologyPanel } from './TopologyPanel'

interface ControlBarProps {
  sceneRef: RefObject<PipelineSceneHandle | null>
}

const idleButton =
  'inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-border)] bg-transparent px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]'

export function ControlBar({ sceneRef }: ControlBarProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const fileMenuRef = useRef<HTMLDivElement>(null)
  const [recording, setRecording] = useState(false)
  const [savedPipelines, setSavedPipelines] = useState<SavedPipelineSummary[]>([])
  const [panelOpen, setPanelOpen] = useState(false)
  const [fileMenuOpen, setFileMenuOpen] = useState(false)
  const viewMode = usePipelineStore((state) => state.viewMode)
  const exportQuality = usePipelineStore((state) => state.exportQuality)
  const recordDuration = usePipelineStore((state) => state.recordDuration)
  const setExportQuality = usePipelineStore((state) => state.setExportQuality)
  const setRecordDuration = usePipelineStore((state) => state.setRecordDuration)
  const trafficMode = usePipelineStore((state) => state.trafficMode)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const alertSourceId = usePipelineStore((state) => state.alertSourceId)
  const alertTargetId = usePipelineStore((state) => state.alertTargetId)
  const nodes = usePipelineStore((state) => state.nodes)
  const autoRotate = usePipelineStore((state) => state.autoRotate)
  const nodeSpin = usePipelineStore((state) => state.nodeSpin)
  const spinSpeed = usePipelineStore((state) => state.spinSpeed)
  const nodeSpinSpeed = usePipelineStore((state) => state.nodeSpinSpeed)
  const editMode = usePipelineStore((state) => state.editMode)
  const snapToGrid = usePipelineStore((state) => state.snapToGrid)
  const savedPipelineName = usePipelineStore((state) => state.savedPipelineName)
  const toggleEditMode = usePipelineStore((state) => state.toggleEditMode)
  const toggleSnapToGrid = usePipelineStore((state) => state.toggleSnapToGrid)
  const toggleTrafficMode = usePipelineStore((state) => state.toggleTrafficMode)
  const toggleViewMode = usePipelineStore((state) => state.toggleViewMode)
  const toggleAlert = usePipelineStore((state) => state.toggleAlert)
  const setAlertSourceId = usePipelineStore((state) => state.setAlertSourceId)
  const setAlertTargetId = usePipelineStore((state) => state.setAlertTargetId)
  const toggleAutoRotate = usePipelineStore((state) => state.toggleAutoRotate)
  const toggleNodeSpin = usePipelineStore((state) => state.toggleNodeSpin)
  const setSpinSpeed = usePipelineStore((state) => state.setSpinSpeed)
  const setNodeSpinSpeed = usePipelineStore((state) => state.setNodeSpinSpeed)
  const resetToPreset = usePipelineStore((state) => state.resetToPreset)
  const importSnapshot = usePipelineStore((state) => state.importSnapshot)
  const exportSnapshot = usePipelineStore((state) => state.exportSnapshot)
  const setToast = usePipelineStore((state) => state.setToast)
  const eps = useEpsCounter(trafficMode, alertActive)

  const refreshSavedPipelines = async () => {
    try {
      setSavedPipelines(await listSavedPipelines())
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load saved topologies.'
      setToast(message)
    }
  }

  useEffect(() => {
    let cancelled = false
    void listSavedPipelines()
      .then((pipelines) => {
        if (!cancelled) setSavedPipelines(pipelines)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const message = error instanceof Error ? error.message : 'Could not load saved topologies.'
        setToast(message)
      })
    return () => {
      cancelled = true
    }
  }, [setToast])

  useEffect(() => {
    if (!panelOpen && !fileMenuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (panelOpen && panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setPanelOpen(false)
      }
      if (fileMenuOpen && fileMenuRef.current && !fileMenuRef.current.contains(event.target as Node)) {
        setFileMenuOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPanelOpen(false)
        setFileMenuOpen(false)
      }
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [panelOpen, fileMenuOpen])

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
    <header className="relative z-50 border-b border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2 md:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-2 flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-[5px] border border-[var(--theme-border)] bg-[var(--theme-surface)]">
            <Activity size={14} className="text-[var(--theme-accent)]" />
          </div>
          <div>
            <div className="text-[12px] font-semibold text-[var(--theme-text)]">3D Pipeline</div>
            <div className="hidden font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--theme-muted)] sm:block">
              System flow visualizer
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-full border border-[var(--theme-border)] px-2 py-0.5">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#51CFAC] opacity-50" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#51CFAC]" />
          </span>
          <span className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-[#51CFAC]">
            Pipeline LIVE
          </span>
        </div>

        <div className="rounded-full border border-[var(--theme-border)] px-2 py-0.5 font-mono text-[10px] text-[var(--theme-text)]">
          {eps.toLocaleString()} eps
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={toggleViewMode}
            className={`${idleButton} ${viewMode === '2d' ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]' : ''}`}
          >
            {viewMode === '2d' ? <Box size={12} /> : <Square size={12} />}
            {viewMode === '2d' ? '3D view' : '2D view'}
          </button>
          <button
            type="button"
            onClick={toggleEditMode}
            className={`${idleButton} ${editMode ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]' : ''}`}
          >
            <PanelRight size={12} />
            Edit Mode
          </button>
          <button
            type="button"
            onClick={toggleSnapToGrid}
            aria-pressed={snapToGrid === true}
            className={
              snapToGrid === true
                ? 'inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-accent)] bg-transparent px-2 py-1 font-mono text-[10px] text-[var(--theme-accent)]'
                : idleButton
            }
          >
            <Grid3x3 size={12} />
            {snapToGrid === true ? 'Stop snap' : 'Snap grid'}
          </button>
          <button
            type="button"
            onClick={toggleTrafficMode}
            className={`${idleButton} ${trafficMode === 'high' ? 'border-[#E9BC67] text-[#E9BC67]' : ''}`}
          >
            {trafficMode === 'high' ? 'High Load Spike' : 'Normal Traffic'}
          </button>
          <button
            type="button"
            onClick={toggleAlert}
            className={`${idleButton} ${alertActive ? 'border-[#F27570] text-[#F27570]' : ''}`}
          >
            <AlertTriangle size={12} />
            {alertActive ? 'Resolve Alert' : 'Trigger Alert'}
          </button>
          <label className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
            From
            <select
              value={alertSourceId ?? ''}
              onChange={(event) => setAlertSourceId(event.target.value || null)}
              className="max-w-[120px] rounded-[4px] border border-[var(--theme-border)] bg-[var(--theme-panel)] px-1 py-0.5 font-mono text-[10px] text-[var(--theme-text)]"
              aria-label="Alert source"
            >
              <option value="">Source</option>
              {nodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.label}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
            To
            <select
              value={alertTargetId ?? ''}
              onChange={(event) => setAlertTargetId(event.target.value || null)}
              className="max-w-[120px] rounded-[4px] border border-[var(--theme-border)] bg-[var(--theme-panel)] px-1 py-0.5 font-mono text-[10px] text-[var(--theme-text)]"
              aria-label="Alert destination"
            >
              <option value="">Destination</option>
              {nodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={toggleAutoRotate}
            className={`${idleButton} ${autoRotate ? '' : 'border-[var(--theme-accent)] text-[var(--theme-accent)]'}`}
          >
            {autoRotate ? <Pause size={12} /> : <Play size={12} />}
            {autoRotate ? 'Stop spin' : 'Start spin'}
          </button>
          <button
            type="button"
            onClick={toggleNodeSpin}
            className={`${idleButton} ${nodeSpin ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]' : ''}`}
          >
            {nodeSpin ? <Pause size={12} /> : <Play size={12} />}
            {nodeSpin ? 'Stop node spin' : 'Spin nodes'}
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
            Spin
            <input
              type="range"
              min={MIN_SPIN_SPEED}
              max={MAX_SPIN_SPEED}
              step={0.05}
              value={spinSpeed}
              onChange={(event) => setSpinSpeed(Number(event.target.value))}
              className="w-16"
              aria-label="Spin speed"
            />
            <span className="w-8 text-right text-[var(--theme-muted)]">{spinSpeed.toFixed(2)}x</span>
          </label>
          <label className="inline-flex items-center gap-1.5 rounded-[5px] border border-[var(--theme-border)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]">
            Node spin
            <input
              type="range"
              min={MIN_SPIN_SPEED}
              max={MAX_SPIN_SPEED}
              step={0.05}
              value={Number.isFinite(nodeSpinSpeed) ? nodeSpinSpeed : 1}
              onChange={(event) => setNodeSpinSpeed(Number(event.target.value))}
              className="w-16"
              aria-label="Node spin speed"
            />
            <span className="w-8 text-right text-[var(--theme-muted)]">
              {(Number.isFinite(nodeSpinSpeed) ? nodeSpinSpeed : 1).toFixed(2)}x
            </span>
          </label>
          <div className="relative" ref={panelRef}>
            <button
              type="button"
              onClick={() => setPanelOpen((open) => !open)}
              className={`${idleButton} ${panelOpen ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]' : ''}`}
              aria-expanded={panelOpen}
              aria-haspopup="dialog"
            >
              <Layers size={12} />
              {savedPipelineName ?? 'Topologies'}
            </button>
            {panelOpen && (
              <TopologyPanel
                savedPipelines={savedPipelines}
                onRefresh={refreshSavedPipelines}
                onClose={() => setPanelOpen(false)}
              />
            )}
          </div>
          <div className="relative" ref={fileMenuRef}>
            <button
              type="button"
              onClick={() => setFileMenuOpen((open) => !open)}
              className={`${idleButton} ${fileMenuOpen ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]' : ''}`}
              aria-expanded={fileMenuOpen}
              aria-haspopup="menu"
            >
              <FolderOpen size={12} />
              {recording ? 'Recording…' : 'File'}
            </button>
            {fileMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+6px)] z-50 w-56 rounded-[8px] border border-[var(--theme-border)] bg-[var(--theme-surface)] p-1.5 shadow-2xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFileMenuOpen(false)
                    fileRef.current?.click()
                  }}
                  className="flex w-full items-center gap-1.5 rounded-[5px] px-2 py-1.5 text-left font-mono text-[10px] text-[var(--theme-text)] hover:bg-[var(--theme-panel)]"
                >
                  <FolderOpen size={12} />
                  Import
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFileMenuOpen(false)
                    exportJson()
                  }}
                  className="flex w-full items-center gap-1.5 rounded-[5px] px-2 py-1.5 text-left font-mono text-[10px] text-[var(--theme-text)] hover:bg-[var(--theme-panel)]"
                >
                  <Download size={12} />
                  Export
                </button>
                <div className="px-2 pb-1 pt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--theme-muted)]">
                  Quality
                </div>
                <div className="mb-1 grid grid-cols-3 gap-1 px-1">
                  {(['regular', 'high', 'highest'] as const).map((quality) => (
                    <button
                      key={quality}
                      type="button"
                      onClick={() => setExportQuality(quality)}
                      className={`rounded-[5px] border px-1 py-1 font-mono text-[10px] capitalize ${
                        exportQuality === quality
                          ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                          : 'border-[var(--theme-border)] text-[var(--theme-text)]'
                      }`}
                    >
                      {quality}
                    </button>
                  ))}
                </div>
                <div className="px-2 pb-1 pt-1 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--theme-muted)]">
                  Length
                </div>
                <div className="mb-1 grid grid-cols-3 gap-1 px-1">
                  {([5, 10, 15] as const).map((duration) => (
                    <button
                      key={duration}
                      type="button"
                      onClick={() => setRecordDuration(duration)}
                      className={`rounded-[5px] border px-1 py-1 font-mono text-[10px] ${
                        recordDuration === duration
                          ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                          : 'border-[var(--theme-border)] text-[var(--theme-text)]'
                      }`}
                    >
                      {duration}s
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFileMenuOpen(false)
                    void record()
                  }}
                  disabled={recording}
                  className="flex w-full items-center gap-1.5 rounded-[5px] px-2 py-1.5 text-left font-mono text-[10px] text-[var(--theme-text)] hover:bg-[var(--theme-panel)] disabled:opacity-60"
                >
                  <Video size={12} />
                  Record {recordDuration}s
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFileMenuOpen(false)
                    resetToPreset()
                  }}
                  className="flex w-full items-center gap-1.5 rounded-[5px] px-2 py-1.5 text-left font-mono text-[10px] text-[var(--theme-text)] hover:bg-[var(--theme-panel)]"
                >
                  <RotateCcw size={12} />
                  Reset
                </button>
              </div>
            )}
          </div>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />
        </div>
      </div>
    </header>
  )
}
