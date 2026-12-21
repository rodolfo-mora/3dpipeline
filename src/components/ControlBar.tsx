import {
  Activity,
  AlertTriangle,
  Download,
  FolderOpen,
  PanelRight,
  Pause,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Video,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react'
import { PRESETS } from '../data/presets'
import { useEpsCounter } from '../hooks/useEpsCounter'
import { MAX_SPIN_SPEED, MIN_SPIN_SPEED } from '../lib/constants'
import {
  createSavedPipeline,
  deleteSavedPipeline,
  getSavedPipeline,
  listSavedPipelines,
  updateSavedPipeline,
  type SavedPipelineSummary,
} from '../lib/pipelineApi'
import { parsePipelineJson } from '../lib/validation'
import { usePipelineStore } from '../store/usePipelineStore'
import type { PipelineSceneHandle } from './PipelineScene3D'

interface ControlBarProps {
  sceneRef: RefObject<PipelineSceneHandle | null>
}

const idleButton =
  'inline-flex items-center gap-1.5 rounded-[5px] border border-[#3a5558] bg-transparent px-2 py-1 font-mono text-[10px] text-[#EDE6D9]'

export function ControlBar({ sceneRef }: ControlBarProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [recording, setRecording] = useState(false)
  const [savedPipelines, setSavedPipelines] = useState<SavedPipelineSummary[]>([])
  const [saving, setSaving] = useState(false)
  const trafficMode = usePipelineStore((state) => state.trafficMode)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const autoRotate = usePipelineStore((state) => state.autoRotate)
  const spinSpeed = usePipelineStore((state) => state.spinSpeed)
  const editMode = usePipelineStore((state) => state.editMode)
  const presetId = usePipelineStore((state) => state.presetId)
  const savedPipelineId = usePipelineStore((state) => state.savedPipelineId)
  const savedPipelineName = usePipelineStore((state) => state.savedPipelineName)
  const toggleEditMode = usePipelineStore((state) => state.toggleEditMode)
  const toggleTrafficMode = usePipelineStore((state) => state.toggleTrafficMode)
  const toggleAlert = usePipelineStore((state) => state.toggleAlert)
  const toggleAutoRotate = usePipelineStore((state) => state.toggleAutoRotate)
  const setSpinSpeed = usePipelineStore((state) => state.setSpinSpeed)
  const loadPreset = usePipelineStore((state) => state.loadPreset)
  const resetToPreset = usePipelineStore((state) => state.resetToPreset)
  const importSnapshot = usePipelineStore((state) => state.importSnapshot)
  const loadSavedPipeline = usePipelineStore((state) => state.loadSavedPipeline)
  const setSavedPipeline = usePipelineStore((state) => state.setSavedPipeline)
  const exportSnapshot = usePipelineStore((state) => state.exportSnapshot)
  const setToast = usePipelineStore((state) => state.setToast)
  const eps = useEpsCounter(trafficMode, alertActive)

  const refreshSavedPipelines = async () => {
    try {
      setSavedPipelines(await listSavedPipelines())
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load saved pipelines.'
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
        const message = error instanceof Error ? error.message : 'Could not load saved pipelines.'
        setToast(message)
      })
    return () => {
      cancelled = true
    }
  }, [setToast])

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

  const savePipeline = async (asNew: boolean) => {
    if (saving) return
    const snapshot = exportSnapshot()
    try {
      setSaving(true)
      if (!asNew && savedPipelineId && savedPipelineName) {
        const saved = await updateSavedPipeline(savedPipelineId, savedPipelineName, snapshot)
        setSavedPipeline(saved.id, saved.name)
        await refreshSavedPipelines()
        setToast(`Saved ${saved.name}.`)
        return
      }

      const suggested = savedPipelineName ?? 'My pipeline'
      const name = window.prompt('Save pipeline as', suggested)?.trim()
      if (!name) return
      const saved = await createSavedPipeline(name, snapshot)
      setSavedPipeline(saved.id, saved.name)
      await refreshSavedPipelines()
      setToast(`Saved ${saved.name}.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save pipeline.'
      setToast(message)
    } finally {
      setSaving(false)
    }
  }

  const loadPipeline = async (id: string) => {
    if (!id) return
    try {
      const saved = await getSavedPipeline(id)
      loadSavedPipeline(saved.id, saved.name, saved.snapshot)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load pipeline.'
      setToast(message)
    }
  }

  const removePipeline = async () => {
    if (!savedPipelineId || !savedPipelineName) {
      setToast('Load a saved pipeline before deleting it.')
      return
    }
    if (!window.confirm(`Delete saved pipeline "${savedPipelineName}"?`)) return
    try {
      await deleteSavedPipeline(savedPipelineId)
      setSavedPipeline(null, null)
      await refreshSavedPipelines()
      setToast(`Deleted ${savedPipelineName}.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not delete pipeline.'
      setToast(message)
    }
  }

  const record = async () => {
    if (recording) return
    const handle = sceneRef.current
    if (!handle) {
      setToast('3D canvas is not ready to record.')
      return
    }
    setRecording(true)
    setToast('Recording 5s WebM…')
    try {
      await handle.recordFiveSeconds()
      setToast('Downloaded pipeline-3d.webm')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Recording failed.'
      setToast(message)
    } finally {
      setRecording(false)
    }
  }

  return (
    <header className="z-30 border-b border-[#2a4548] bg-[#122022] px-3 py-2 md:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-2 flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-[5px] border border-[#3a5558] bg-[#0d181a]">
            <Activity size={14} className="text-[#69BFE0]" />
          </div>
          <div>
            <div className="text-[13px] font-semibold text-[#EDE6D9]">3D Pipeline</div>
            <div className="hidden font-mono text-[9px] uppercase tracking-[0.16em] text-[#8aa0a6] sm:block">
              System flow visualizer
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-full border border-[#3a5558] px-2 py-0.5">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#51CFAC] opacity-50" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#51CFAC]" />
          </span>
          <span className="font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-[#51CFAC]">
            Pipeline LIVE
          </span>
        </div>

        <div className="rounded-full border border-[#3a5558] px-2 py-0.5 font-mono text-[10px] text-[#EDE6D9]">
          {eps.toLocaleString()} eps
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={toggleEditMode}
            className={`${idleButton} ${editMode ? 'border-[#69BFE0] text-[#69BFE0]' : ''}`}
          >
            <PanelRight size={12} />
            Edit Mode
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
          <button
            type="button"
            onClick={toggleAutoRotate}
            className={`${idleButton} ${autoRotate ? '' : 'border-[#69BFE0] text-[#69BFE0]'}`}
          >
            {autoRotate ? <Pause size={12} /> : <Play size={12} />}
            {autoRotate ? 'Stop spin' : 'Start spin'}
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#3a5558] px-2 py-1 font-mono text-[10px] text-[#EDE6D9]">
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
            <span className="w-8 text-right text-[#8aa0a6]">{spinSpeed.toFixed(2)}x</span>
          </label>
          <select
            value={PRESETS.some((preset) => preset.id === presetId) ? presetId : 'custom'}
            onChange={(event) => {
              if (event.target.value !== 'custom') loadPreset(event.target.value)
            }}
            className="rounded-[5px] border border-[#3a5558] bg-[#0d181a] px-2 py-1 font-mono text-[10px] text-[#EDE6D9]"
          >
            {PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
            <option value="custom">Custom topology</option>
          </select>
          <select
            value={savedPipelineId ?? ''}
            onChange={(event) => {
              void loadPipeline(event.target.value)
            }}
            className="rounded-[5px] border border-[#3a5558] bg-[#0d181a] px-2 py-1 font-mono text-[10px] text-[#EDE6D9]"
            aria-label="Load saved pipeline"
          >
            <option value="">Load saved pipeline</option>
            {savedPipelines.map((pipeline) => (
              <option key={pipeline.id} value={pipeline.id}>
                {pipeline.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              void savePipeline(false)
            }}
            disabled={saving}
            className={`${idleButton} disabled:opacity-60`}
          >
            <Save size={12} />
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            onClick={() => {
              void savePipeline(true)
            }}
            disabled={saving}
            className={`${idleButton} disabled:opacity-60`}
          >
            Save as
          </button>
          <button
            type="button"
            onClick={() => {
              void removePipeline()
            }}
            disabled={!savedPipelineId}
            className={`${idleButton} disabled:opacity-60`}
          >
            <Trash2 size={12} />
            Delete
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className={idleButton}>
            <FolderOpen size={12} />
            Import
          </button>
          <button type="button" onClick={exportJson} className={idleButton}>
            <Download size={12} />
            Export
          </button>
          <button type="button" onClick={resetToPreset} className={idleButton}>
            <RotateCcw size={12} />
            Reset
          </button>
          <button
            type="button"
            onClick={() => {
              void record()
            }}
            disabled={recording}
            className={`${idleButton} disabled:opacity-60`}
          >
            <Video size={12} />
            {recording ? 'Recording…' : 'Record 5s'}
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />
        </div>
      </div>
    </header>
  )
}
