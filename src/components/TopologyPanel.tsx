import { FolderOpen, Save, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { PRESETS } from '../data/presets'
import {
  createSavedPipeline,
  deleteSavedPipeline,
  getSavedPipeline,
  updateSavedPipeline,
  type SavedPipelineSummary,
} from '../lib/pipelineApi'
import { usePipelineStore } from '../store/usePipelineStore'

interface TopologyPanelProps {
  savedPipelines: SavedPipelineSummary[]
  onRefresh: () => Promise<void>
  onClose: () => void
}

const panelButton =
  'inline-flex items-center justify-center gap-1.5 rounded-[5px] border border-[#3a5558] bg-transparent px-2 py-1 font-mono text-[10px] text-[#EDE6D9] disabled:opacity-60'

export function TopologyPanel({ savedPipelines, onRefresh, onClose }: TopologyPanelProps) {
  const presetId = usePipelineStore((state) => state.presetId)
  const savedPipelineId = usePipelineStore((state) => state.savedPipelineId)
  const savedPipelineName = usePipelineStore((state) => state.savedPipelineName)
  const loadPreset = usePipelineStore((state) => state.loadPreset)
  const loadSavedPipeline = usePipelineStore((state) => state.loadSavedPipeline)
  const setSavedPipeline = usePipelineStore((state) => state.setSavedPipeline)
  const exportSnapshot = usePipelineStore((state) => state.exportSnapshot)
  const setToast = usePipelineStore((state) => state.setToast)
  const [draftName, setDraftName] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const name = draftName ?? savedPipelineName ?? ''

  const requireName = () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setToast('Enter a topology name.')
      return null
    }
    if (trimmed.length > 80) {
      setToast('Topology names can be at most 80 characters.')
      return null
    }
    return trimmed
  }

  const saveCurrent = async (asNew: boolean) => {
    if (saving) return
    const trimmed = requireName()
    if (!trimmed) return
    const snapshot = exportSnapshot()
    try {
      setSaving(true)
      if (!asNew && savedPipelineId) {
        const saved = await updateSavedPipeline(savedPipelineId, trimmed, snapshot)
        setSavedPipeline(saved.id, saved.name)
        setDraftName(null)
        await onRefresh()
        setToast(`Saved ${saved.name}.`)
        return
      }
      const saved = await createSavedPipeline(trimmed, snapshot)
      setSavedPipeline(saved.id, saved.name)
      setDraftName(null)
      await onRefresh()
      setToast(`Saved ${saved.name}.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save topology.'
      setToast(message)
    } finally {
      setSaving(false)
    }
  }

  const loadPipeline = async (id: string) => {
    try {
      const saved = await getSavedPipeline(id)
      loadSavedPipeline(saved.id, saved.name, saved.snapshot)
      setDraftName(null)
      setPendingDeleteId(null)
      setToast(`Loaded ${saved.name}.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load topology.'
      setToast(message)
    }
  }

  const removePipeline = async (id: string, pipelineName: string) => {
    try {
      await deleteSavedPipeline(id)
      if (savedPipelineId === id) {
        setSavedPipeline(null, null)
        setDraftName('')
      }
      setPendingDeleteId(null)
      await onRefresh()
      setToast(`Deleted ${pipelineName}.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not delete topology.'
      setToast(message)
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Saved topologies"
      className="absolute right-0 top-[calc(100%+6px)] z-40 w-[min(92vw,340px)] rounded-[8px] border border-[#3a5558] bg-[#0d181a] p-3 shadow-2xl"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8aa0a6]">Topologies</div>
        <button type="button" onClick={onClose} className={panelButton}>
          Close
        </button>
      </div>

      <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.16em] text-[#8aa0a6]" htmlFor="topology-name">
        Name
      </label>
      <input
        id="topology-name"
        value={name}
        onChange={(event) => setDraftName(event.target.value)}
        placeholder="Type a topology name"
        maxLength={80}
        className="mb-2 w-full rounded-[5px] border border-[#3a5558] bg-[#122022] px-2 py-1.5 font-mono text-[11px] text-[#EDE6D9] outline-none placeholder:text-[#8aa0a6] focus:border-[#69BFE0]"
      />
      <div className="mb-3 flex flex-wrap gap-1.5">
        <button type="button" onClick={() => void saveCurrent(false)} disabled={saving} className={panelButton}>
          <Save size={12} />
          {saving ? 'Saving…' : 'Save'}
        </button>
        {savedPipelineId && (
          <button type="button" onClick={() => void saveCurrent(true)} disabled={saving} className={panelButton}>
            Save as new
          </button>
        )}
      </div>

      <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[#8aa0a6]">Start from</div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              loadPreset(preset.id)
              onClose()
            }}
            className={`${panelButton} ${presetId === preset.id ? 'border-[#69BFE0] text-[#69BFE0]' : ''}`}
          >
            {preset.name}
          </button>
        ))}
      </div>

      <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[#8aa0a6]">Saved</div>
      {savedPipelines.length === 0 ? (
        <p className="font-mono text-[11px] text-[#8aa0a6]">No saved topologies yet.</p>
      ) : (
        <ul className="max-h-56 space-y-1.5 overflow-auto">
          {savedPipelines.map((pipeline) => {
            const active = pipeline.id === savedPipelineId
            const confirming = pendingDeleteId === pipeline.id
            return (
              <li
                key={pipeline.id}
                className={`rounded-[6px] border px-2 py-1.5 ${active ? 'border-[#69BFE0] bg-[#122022]' : 'border-[#2a4548]'}`}
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void loadPipeline(pipeline.id)}
                    className="min-w-0 flex-1 truncate text-left font-mono text-[11px] text-[#EDE6D9]"
                    aria-label={`Load ${pipeline.name}`}
                  >
                    <FolderOpen size={12} className="mr-1.5 inline text-[#8aa0a6]" />
                    {pipeline.name}
                  </button>
                  {confirming ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void removePipeline(pipeline.id, pipeline.name)}
                        className={`${panelButton} border-[#F27570] text-[#F27570]`}
                      >
                        Delete
                      </button>
                      <button type="button" onClick={() => setPendingDeleteId(null)} className={panelButton}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Delete ${pipeline.name}`}
                      onClick={() => setPendingDeleteId(pipeline.id)}
                      className={panelButton}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
