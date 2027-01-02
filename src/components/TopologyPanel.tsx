import { Copy, FolderOpen, Link2, Save, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PRESETS } from '../data/presets'
import { embedIframeSnippet, embedUrl } from '../lib/embed'
import {
  createPipelineShare,
  createSavedPipeline,
  deleteSavedPipeline,
  getSavedPipeline,
  listPipelineVersions,
  listSavedPipelines,
  restorePipelineVersion,
  revokePipelineShare,
  rotatePipelineShare,
  updateSavedPipeline,
  type PipelineVersionSummary,
  type SavedPipelineSummary,
} from '../lib/pipelineApi'
import { usePipelineStore } from '../store/usePipelineStore'

const panelButton =
  'inline-flex items-center justify-center gap-1.5 rounded-[5px] border border-[var(--theme-border)] bg-transparent px-2 py-1 font-mono text-[10px] text-[var(--theme-text)] disabled:opacity-60'

export function TopologyPanel() {
  const presetId = usePipelineStore((state) => state.presetId)
  const savedPipelineId = usePipelineStore((state) => state.savedPipelineId)
  const savedPipelineName = usePipelineStore((state) => state.savedPipelineName)
  const loadPreset = usePipelineStore((state) => state.loadPreset)
  const loadSavedPipeline = usePipelineStore((state) => state.loadSavedPipeline)
  const setSavedPipeline = usePipelineStore((state) => state.setSavedPipeline)
  const exportSnapshot = usePipelineStore((state) => state.exportSnapshot)
  const setToast = usePipelineStore((state) => state.setToast)
  const [savedPipelines, setSavedPipelines] = useState<SavedPipelineSummary[]>([])
  const [loadingSaved, setLoadingSaved] = useState(true)
  const [draftName, setDraftName] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [sharingId, setSharingId] = useState<string | null>(null)
  const [shareDetails, setShareDetails] = useState<{ id: string; name: string; token: string } | null>(null)
  const [versions, setVersions] = useState<PipelineVersionSummary[]>([])
  const name = draftName ?? savedPipelineName ?? ''

  const refreshSavedPipelines = async () => {
    try {
      setSavedPipelines(await listSavedPipelines())
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load saved topologies.'
      setToast(message)
    } finally {
      setLoadingSaved(false)
    }
  }

  useEffect(() => {
    if (!savedPipelineId) return
    let cancelled = false
    void listPipelineVersions(savedPipelineId)
      .then((next) => {
        if (!cancelled) setVersions(next)
      })
      .catch(() => {
        if (!cancelled) setVersions([])
      })
    return () => {
      cancelled = true
    }
  }, [savedPipelineId])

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
      .finally(() => {
        if (!cancelled) setLoadingSaved(false)
      })
    return () => {
      cancelled = true
    }
  }, [setToast])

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
        await refreshSavedPipelines()
        setVersions(await listPipelineVersions(saved.id))
        setToast(`Saved ${saved.name}.`)
        return
      }
      const saved = await createSavedPipeline(trimmed, snapshot)
      setSavedPipeline(saved.id, saved.name)
      setDraftName(null)
      await refreshSavedPipelines()
      setVersions(await listPipelineVersions(saved.id))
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
      if (shareDetails?.id === id) setShareDetails(null)
      setPendingDeleteId(null)
      await refreshSavedPipelines()
      setToast(`Deleted ${pipelineName}.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not delete topology.'
      setToast(message)
    }
  }

  const sharePipeline = async (id: string, pipelineName: string) => {
    if (sharingId) return
    try {
      setSharingId(id)
      const saved = await createPipelineShare(id)
      if (!saved.shareToken) throw new Error('Share link was invalid.')
      setShareDetails({ id: saved.id, name: saved.name, token: saved.shareToken })
      await refreshSavedPipelines()
      setToast(`Share link ready for ${pipelineName}.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not create a share link.'
      setToast(message)
    } finally {
      setSharingId(null)
    }
  }

  const copyShareValue = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setToast(`${label} copied.`)
    } catch {
      setToast(`Copy failed. Select the ${label.toLowerCase()} and copy it manually.`)
    }
  }

  return (
    <div role="region" aria-label="Saved topologies" className="space-y-3">
      <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]" htmlFor="topology-name">
        Name
      </label>
      <input
        id="topology-name"
        value={name}
        onChange={(event) => setDraftName(event.target.value)}
        placeholder="Type a topology name"
        maxLength={80}
        className="w-full rounded-[5px] border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)] outline-none placeholder:text-[var(--theme-muted)] focus:border-[var(--theme-accent)]"
      />
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => void saveCurrent(false)} disabled={saving} className={panelButton}>
          <Save size={12} />
          {saving ? 'Saving…' : 'Save'}
        </button>
        {savedPipelineId && (
          <button type="button" onClick={() => void saveCurrent(true)} disabled={saving} className={panelButton}>
            Save as new
          </button>
        )}
        {savedPipelineId && savedPipelineName && pendingDeleteId !== savedPipelineId && (
          <>
            <button
              type="button"
              onClick={() => void sharePipeline(savedPipelineId, savedPipelineName)}
              disabled={sharingId === savedPipelineId}
              className={panelButton}
            >
              <Link2 size={12} />
              {sharingId === savedPipelineId ? 'Sharing…' : 'Share'}
            </button>
            <button
              type="button"
              onClick={() => setPendingDeleteId(savedPipelineId)}
              className={`${panelButton} border-[#F27570] text-[#F27570]`}
            >
              <Trash2 size={12} />
              Delete
            </button>
          </>
        )}
      </div>
      {shareDetails && (
        <div className="space-y-1.5 rounded-[6px] border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5">
          <div className="font-mono text-[10px] text-[var(--theme-text)]">Embed {shareDetails.name}</div>
          <input
            readOnly
            value={embedUrl(shareDetails.token)}
            aria-label="Share URL"
            className="w-full rounded-[5px] border border-[var(--theme-border)] bg-[var(--theme-surface)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]"
          />
          <textarea
            readOnly
            value={embedIframeSnippet(shareDetails.token, shareDetails.name)}
            aria-label="Embed iframe"
            rows={3}
            className="w-full resize-none rounded-[5px] border border-[var(--theme-border)] bg-[var(--theme-surface)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)]"
          />
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void copyShareValue(embedUrl(shareDetails.token), 'Share URL')}
              className={panelButton}
            >
              <Copy size={12} />
              Copy URL
            </button>
            <button
              type="button"
              onClick={() => void copyShareValue(embedIframeSnippet(shareDetails.token, shareDetails.name), 'Embed code')}
              className={panelButton}
            >
              <Copy size={12} />
              Copy embed
            </button>
            <button
              type="button"
              onClick={() => {
                void rotatePipelineShare(shareDetails.id)
                  .then((saved) => {
                    if (!saved.shareToken) throw new Error('Share rotate was invalid.')
                    setShareDetails({ id: saved.id, name: saved.name, token: saved.shareToken })
                    return refreshSavedPipelines()
                  })
                  .then(() => setToast('Share link rotated.'))
                  .catch((error: unknown) => {
                    setToast(error instanceof Error ? error.message : 'Could not rotate the share link.')
                  })
              }}
              className={panelButton}
            >
              Rotate link
            </button>
            <button
              type="button"
              onClick={() => {
                void revokePipelineShare(shareDetails.id)
                  .then(() => {
                    setShareDetails(null)
                    return refreshSavedPipelines()
                  })
                  .then(() => setToast('Share link revoked.'))
                  .catch((error: unknown) => {
                    setToast(error instanceof Error ? error.message : 'Could not revoke the share link.')
                  })
              }}
              className={`${panelButton} border-[#F27570] text-[#F27570]`}
            >
              Revoke link
            </button>
          </div>
        </div>
      )}

      {savedPipelineId && savedPipelineName && pendingDeleteId === savedPipelineId && (
        <div className="rounded-[6px] border border-[#F27570] bg-[var(--theme-panel)] px-2 py-1.5">
          <div className="mb-1.5 font-mono text-[10px] text-[var(--theme-text)]">Delete {savedPipelineName}?</div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => void removePipeline(savedPipelineId, savedPipelineName)}
              className={`${panelButton} border-[#F27570] text-[#F27570]`}
            >
              Delete
            </button>
            <button type="button" onClick={() => setPendingDeleteId(null)} className={panelButton}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {savedPipelineId && (
        <div>
          <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Versions</div>
          {versions.length === 0 ? (
            <p className="font-mono text-[10px] text-[var(--theme-muted)]">Save this topology to keep version history.</p>
          ) : (
            <ul className="max-h-32 space-y-1 overflow-auto">
              {versions.map((version) => (
                <li key={version.id} className="flex items-center justify-between gap-1.5 rounded-[5px] border border-[var(--theme-border)] px-2 py-1">
                  <span className="truncate font-mono text-[10px] text-[var(--theme-text)]">
                    {version.name} · {new Date(version.createdAt).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    className={panelButton}
                    onClick={() => {
                      void restorePipelineVersion(savedPipelineId, version.id)
                        .then((saved) => {
                          loadSavedPipeline(saved.id, saved.name, saved.snapshot)
                          return listPipelineVersions(saved.id)
                        })
                        .then((next) => {
                          setVersions(next)
                          setToast('Restored a saved version.')
                        })
                        .catch((error: unknown) => {
                          setToast(error instanceof Error ? error.message : 'Could not restore that version.')
                        })
                    }}
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div>
        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Start from</div>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => loadPreset(preset.id)}
              className={`${panelButton} ${presetId === preset.id ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]' : ''}`}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Saved</div>
        {loadingSaved ? (
          <p className="font-mono text-[10px] text-[var(--theme-muted)]">Loading saved topologies…</p>
        ) : savedPipelines.length === 0 ? (
          <p className="font-mono text-[10px] text-[var(--theme-muted)]">No saved topologies yet.</p>
        ) : (
          <ul className="max-h-56 space-y-1.5 overflow-auto">
            {savedPipelines.map((pipeline) => {
              const active = pipeline.id === savedPipelineId
              const confirming = pendingDeleteId === pipeline.id && pipeline.id !== savedPipelineId
              return (
                <li
                  key={pipeline.id}
                  className={`rounded-[6px] border px-2 py-1.5 ${active ? 'border-[var(--theme-accent)] bg-[var(--theme-panel)]' : 'border-[var(--theme-border)]'}`}
                >
                  {confirming ? (
                    <div className="space-y-1.5">
                      <div className="font-mono text-[10px] text-[var(--theme-text)]">Delete {pipeline.name}?</div>
                      <div className="flex gap-1.5">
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
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => void loadPipeline(pipeline.id)}
                        className="w-full min-w-0 text-left font-mono text-[10px] text-[var(--theme-text)]"
                        aria-label={`Load ${pipeline.name} saved ${new Date(pipeline.updatedAt).toLocaleString()}`}
                      >
                        <span className="flex min-w-0 items-start">
                          <FolderOpen size={12} className="mt-0.5 mr-1.5 shrink-0 text-[var(--theme-muted)]" />
                          <span className="min-w-0 break-words">{pipeline.name}</span>
                        </span>
                        <span className="mt-0.5 block pl-[18px] font-mono text-[9px] text-[var(--theme-muted)]">
                          {new Date(pipeline.updatedAt).toLocaleString()}
                        </span>
                      </button>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          title="Share"
                          aria-label={`Share ${pipeline.name} saved ${new Date(pipeline.updatedAt).toLocaleString()}`}
                          onClick={() => void sharePipeline(pipeline.id, pipeline.name)}
                          disabled={sharingId === pipeline.id}
                          className={panelButton}
                        >
                          <Link2 size={12} />
                          Share
                        </button>
                        <button
                          type="button"
                          title="Delete"
                          aria-label={`Delete ${pipeline.name} saved ${new Date(pipeline.updatedAt).toLocaleString()}`}
                          onClick={() => setPendingDeleteId(pipeline.id)}
                          className={`${panelButton} border-[#F27570] text-[#F27570]`}
                        >
                          <Trash2 size={12} />
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
