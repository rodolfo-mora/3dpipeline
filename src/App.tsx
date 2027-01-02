import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ControlBar } from './components/ControlBar'
import { DetailBreadcrumb } from './components/DetailBreadcrumb'
import { DetailTransitionFade } from './components/DetailTransitionFade'
import { EditorPanel } from './components/EditorPanel'
import { InsertToolbar } from './components/InsertToolbar'
import { FlyoverBar } from './components/FlyoverBar'
import { LoginScreen } from './components/LoginScreen'
import { PipelineScene2D } from './components/PipelineScene2D'
import { PipelineScene3D, type PipelineSceneHandle } from './components/PipelineScene3D'
import { SignalLegend } from './components/SignalLegend'
import { SnapHeightControl } from './components/SnapHeightControl'
import { clampEditorWidth } from './lib/constants'
import { embedShareToken } from './lib/embed'
import { nextFailureDelayMs } from './lib/nodeFailover'
import { getSession, getSharedPipeline } from './lib/pipelineApi'
import { applyTheme } from './lib/theme'
import { usePipelineStore } from './store/usePipelineStore'

export default function App() {
  const sceneRef = useRef<PipelineSceneHandle | null>(null)
  const viewMode = usePipelineStore((state) => state.viewMode)
  const editMode = usePipelineStore((state) => state.editMode)
  const vectorDrawMode = usePipelineStore((state) => state.vectorDrawMode)
  const setVectorDrawMode = usePipelineStore((state) => state.setVectorDrawMode)
  const toolbarVisible = usePipelineStore((state) => state.toolbarVisible !== false)
  const toggleToolbar = usePipelineStore((state) => state.toggleToolbar)
  const editorWidth = usePipelineStore((state) => state.editorWidth)
  const setEditorWidth = usePipelineStore((state) => state.setEditorWidth)
  const backgroundColor = usePipelineStore((state) => state.backgroundColor)
  const themeWindow = usePipelineStore((state) => state.themeWindow)
  const themePanel = usePipelineStore((state) => state.themePanel)
  const themeAccent = usePipelineStore((state) => state.themeAccent)
  const selectedNodeId = usePipelineStore((state) => state.selectedNodeId)
  const selectedNodeIds = usePipelineStore((state) => state.selectedNodeIds)
  const nodes = usePipelineStore((state) => state.nodes)
  const edges = usePipelineStore((state) => state.edges)
  const toast = usePipelineStore((state) => state.toast)
  const setToast = usePipelineStore((state) => state.setToast)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const randomInterrupts = usePipelineStore((state) => state.randomInterrupts)
  const failureIntervalMin = usePipelineStore((state) => state.failureIntervalMin)
  const failureIntervalMax = usePipelineStore((state) => state.failureIntervalMax)
  const advanceRandomInterrupt = usePipelineStore((state) => state.advanceRandomInterrupt)
  const randomNodeFailures = usePipelineStore((state) => state.randomNodeFailures)
  const advanceRandomNodeFailure = usePipelineStore((state) => state.advanceRandomNodeFailure)
  const incidentPlaying = usePipelineStore((state) => state.incidentPlaying)
  const incidentStepIndex = usePipelineStore((state) => state.incidentStepIndex)
  const incidentSteps = usePipelineStore((state) => state.incidentSteps)
  const advanceIncidentSequence = usePipelineStore((state) => state.advanceIncidentSequence)
  const playIncidentSequence = usePipelineStore((state) => state.playIncidentSequence)
  const undo = usePipelineStore((state) => state.undo)
  const redo = usePipelineStore((state) => state.redo)
  const deleteSelection = usePipelineStore((state) => state.deleteSelection)
  const nudgeSelection = usePipelineStore((state) => state.nudgeSelection)
  const copySelection = usePipelineStore((state) => state.copySelection)
  const pasteClipboard = usePipelineStore((state) => state.pasteClipboard)
  const duplicateSelection = usePipelineStore((state) => state.duplicateSelection)
  const embedMode = usePipelineStore((state) => state.embedMode)
  const loadSharedPipeline = usePipelineStore((state) => state.loadSharedPipeline)
  const playRegionAnimation = usePipelineStore((state) => state.playRegionAnimation)
  const embedToken = embedMode ? embedShareToken() : null
  const [embedStatus, setEmbedStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    embedMode ? 'loading' : 'idle',
  )
  const [embedError, setEmbedError] = useState<string | null>(null)
  const [authStatus, setAuthStatus] = useState<'checking' | 'ready' | 'login'>(embedMode ? 'ready' : 'checking')

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null
  const connectionCount = selectedNode
    ? edges.filter((edge) => edge.source === selectedNode.id || edge.target === selectedNode.id).length
    : 0

  useEffect(() => {
    applyTheme({ window: themeWindow, panel: themePanel, accent: themeAccent })
  }, [themeWindow, themePanel, themeAccent])

  useEffect(() => {
    if (!embedMode || !embedToken) return
    let cancelled = false
    void getSharedPipeline(embedToken)
      .then((shared) => {
        if (cancelled) return
        loadSharedPipeline(shared.name, shared.snapshot)
        document.title = `${shared.name} · Pipeline embed`
        setEmbedStatus('ready')
        if ((shared.snapshot.animationStops?.length ?? 0) >= 2) {
          playRegionAnimation()
        }
        if ((shared.snapshot.incidentSteps?.length ?? 0) > 0) {
          playIncidentSequence()
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return
        const message = error instanceof Error ? error.message : 'Could not load the shared pipeline.'
        setEmbedError(message)
        setEmbedStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [embedMode, embedToken, loadSharedPipeline, playIncidentSequence, playRegionAnimation])

  useEffect(() => {
    if (embedMode) return
    let cancelled = false
    void getSession()
      .then((session) => {
        if (!cancelled) setAuthStatus(session.authenticated ? 'ready' : 'login')
      })
      .catch(() => {
        if (!cancelled) setAuthStatus('login')
      })
    return () => {
      cancelled = true
    }
  }, [embedMode])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 2800)
    return () => window.clearTimeout(id)
  }, [toast, setToast])

  useEffect(() => {
    if (!randomInterrupts) return
    let timeoutId = 0
    const schedule = () => {
      timeoutId = window.setTimeout(() => {
        advanceRandomInterrupt()
        schedule()
      }, nextFailureDelayMs(failureIntervalMin, failureIntervalMax))
    }
    schedule()
    return () => window.clearTimeout(timeoutId)
  }, [randomInterrupts, failureIntervalMin, failureIntervalMax, advanceRandomInterrupt])

  useEffect(() => {
    if (!randomNodeFailures) return
    let timeoutId = 0
    const schedule = () => {
      timeoutId = window.setTimeout(() => {
        advanceRandomNodeFailure()
        schedule()
      }, nextFailureDelayMs(failureIntervalMin, failureIntervalMax))
    }
    schedule()
    return () => window.clearTimeout(timeoutId)
  }, [randomNodeFailures, failureIntervalMin, failureIntervalMax, advanceRandomNodeFailure])

  useEffect(() => {
    if (!incidentPlaying) return
    const step = incidentSteps[incidentStepIndex]
    if (!step) return
    const timeoutId = window.setTimeout(() => advanceIncidentSequence(), step.holdSeconds * 1000)
    return () => window.clearTimeout(timeoutId)
  }, [incidentPlaying, incidentStepIndex, incidentSteps, advanceIncidentSequence])

  useEffect(() => {
    if (embedMode) return
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return
      }
      const meta = event.metaKey || event.ctrlKey
      if (event.key === 'Escape' && usePipelineStore.getState().vectorDrawMode) {
        event.preventDefault()
        setVectorDrawMode(false)
        return
      }
      if (meta && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if (meta && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        redo()
        return
      }
      if (meta && event.key.toLowerCase() === 'c') {
        event.preventDefault()
        copySelection()
        return
      }
      if (meta && event.key.toLowerCase() === 'v') {
        event.preventDefault()
        pasteClipboard()
        return
      }
      if (meta && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        duplicateSelection()
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        deleteSelection()
        return
      }
      const step = event.shiftKey ? 1 : 0.5
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        nudgeSelection([-step, 0, 0])
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        nudgeSelection([step, 0, 0])
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        nudgeSelection(event.shiftKey && usePipelineStore.getState().viewMode === '3d' ? [0, step, 0] : [0, 0, -step])
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        nudgeSelection(event.shiftKey && usePipelineStore.getState().viewMode === '3d' ? [0, -step, 0] : [0, 0, step])
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [copySelection, deleteSelection, duplicateSelection, embedMode, nudgeSelection, pasteClipboard, redo, setVectorDrawMode, undo])

  useEffect(() => {
    const onResize = () => {
      setEditorWidth(clampEditorWidth(usePipelineStore.getState().editorWidth, window.innerWidth))
    }
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [setEditorWidth])

  const startEditorResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault()
    const handle = event.currentTarget
    try {
      handle.setPointerCapture(event.pointerId)
    } catch {
      // Capture can fail for synthetic or already-released pointers.
    }
    const previousCursor = document.body.style.cursor
    const previousUserSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const onMove = (moveEvent: PointerEvent) => {
      setEditorWidth(window.innerWidth - moveEvent.clientX)
    }
    const onUp = (upEvent: PointerEvent) => {
      try {
        if (handle.hasPointerCapture(upEvent.pointerId)) {
          handle.releasePointerCapture(upEvent.pointerId)
        }
      } catch {
        // Ignore release failures after the pointer is already gone.
      }
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousUserSelect
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  if (embedMode) {
    return (
      <div className="relative flex h-full flex-col bg-[var(--theme-window)] text-[var(--theme-text)]">
        <main className="relative min-h-0 flex-1 p-1.5">
          <div
            className="relative h-full overflow-hidden rounded-[10px] border border-[var(--theme-border)]"
            style={{ background: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(backgroundColor) ? backgroundColor : '#070c0e' }}
          >
            {embedStatus === 'ready' ? (
              <>
                <div className="absolute inset-0">
                  {viewMode === '2d' ? <PipelineScene2D ref={sceneRef} /> : <PipelineScene3D ref={sceneRef} />}
                </div>
                <FlyoverBar />
                <DetailBreadcrumb />
                <DetailTransitionFade />
                <div className="absolute inset-x-0 bottom-16 z-10">
                  <SignalLegend />
                </div>
              </>
            ) : (
              <div className="flex h-full items-center justify-center px-4 text-center font-mono text-[11px] text-[var(--theme-muted)]">
                {!embedToken
                  ? 'This embed link is missing a share token.'
                  : embedStatus === 'error'
                    ? embedError ?? 'Could not load the shared pipeline.'
                    : 'Loading shared pipeline…'}
              </div>
            )}
          </div>
        </main>
      </div>
    )
  }

  if (authStatus !== 'ready') {
    return authStatus === 'login' ? (
      <LoginScreen onLoggedIn={() => setAuthStatus('ready')} />
    ) : (
      <div className="flex h-full items-center justify-center bg-[var(--theme-window)] font-mono text-[11px] text-[var(--theme-muted)]">
        Checking session…
      </div>
    )
  }

  return (
    <div className="relative flex h-full flex-col bg-[var(--theme-window)] text-[var(--theme-text)]">
      {toolbarVisible ? (
        <ControlBar sceneRef={sceneRef} />
      ) : (
        <button
          type="button"
          onClick={toggleToolbar}
          title="Show the top toolbar"
          className="absolute left-1/2 top-2 z-50 inline-flex -translate-x-1/2 items-center gap-1 rounded-[5px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-panel)_94%,transparent)] px-2 py-1 font-mono text-[10px] text-[var(--theme-text)] shadow-lg hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]"
        >
          <ChevronDown size={12} />
          Show toolbar
        </button>
      )}
      <div className="relative flex min-h-0 flex-1">
        <main className={`relative min-w-0 flex-1 ${toolbarVisible ? 'p-2 md:p-3' : 'p-1.5'}`}>
          <div
            className="relative h-full overflow-hidden rounded-[10px] border border-[var(--theme-border)]"
            style={{ background: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(backgroundColor) ? backgroundColor : '#070c0e' }}
          >
            <div className="absolute inset-0">
              {viewMode === '2d' ? <PipelineScene2D ref={sceneRef} /> : <PipelineScene3D ref={sceneRef} />}
              <DetailTransitionFade />
              <InsertToolbar />
              <div className={`absolute left-3 z-20 flex max-w-[min(92vw,720px)] flex-col items-start gap-1.5 ${toolbarVisible ? 'top-3' : 'top-10'}`}>
                <div className="pointer-events-none hidden rounded-[6px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-surface)_94%,transparent)] px-2 py-1 font-mono text-[9px] text-[var(--theme-muted)] sm:block">
                  {vectorDrawMode
                    ? 'Click or drag to draw a vector · Esc to cancel'
                    : viewMode === '2d'
                      ? 'Drag empty space to select · Drag a node or label to move · Alt-drag or right-drag to pan · WASD to move · Scroll to zoom'
                      : 'Drag empty space to select · Drag a node or label to move · Alt-drag or right-drag to orbit · WASD to move · Scroll to zoom'}
                </div>
                <DetailBreadcrumb stacked />
              </div>
              {alertActive && (
                <div className={`pointer-events-none absolute right-3 rounded-full border border-[#F27570]/50 bg-[#F27570]/10 px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-[#F27570] ${toolbarVisible ? 'top-3' : 'top-10'}`}>
                  Incident active
                </div>
              )}
            </div>

            {(selectedNodeIds?.length ?? 0) > 1 ? (
              <div className="absolute bottom-3 left-3 z-20 w-[min(92vw,280px)] rounded-[6px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-surface)_94%,transparent)] p-2.5">
                <div className="font-mono text-[10px] font-medium text-[var(--theme-text)]">{selectedNodeIds.length} nodes selected</div>
                <div className="mt-1 font-mono text-[10px] text-[var(--theme-muted)]">Drag any selected node to move the group.</div>
                <SnapHeightControl key={selectedNodeIds.join('|')} compact />
              </div>
            ) : selectedNode ? (
              <div className="absolute bottom-3 left-3 z-20 w-[min(92vw,260px)] rounded-[6px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-surface)_94%,transparent)] p-2.5">
                <div className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: selectedNode.color }}
                  />
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[10px] font-medium text-[var(--theme-text)]">{selectedNode.label}</div>
                    <div className="truncate font-mono text-[10px] text-[var(--theme-muted)]">{selectedNode.subtitle}</div>
                    <div className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--theme-muted)]">
                      {selectedNode.shape} · {connectionCount} links
                      {selectedNode.hasDetailView ? ' · detailed view' : ''}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </main>

        {editMode && (
          <div
            className="absolute inset-y-0 right-0 z-30 h-full max-w-full shrink-0 shadow-2xl md:relative md:shadow-none"
            style={{ width: editorWidth }}
          >
            <button
              type="button"
              aria-label="Resize editor"
              title="Drag to resize editor"
              onPointerDown={startEditorResize}
              className="absolute inset-y-0 left-0 z-10 w-2 cursor-col-resize border-0 bg-transparent p-0 hover:bg-[var(--theme-accent)]/30"
            />
            <EditorPanel sceneRef={sceneRef} />
          </div>
        )}
      </div>

      <SignalLegend />

      {toast && (
        <div className="pointer-events-none absolute bottom-12 right-4 z-40 rounded-[6px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-surface)_94%,transparent)] px-2.5 py-1.5 font-mono text-[10px] text-[var(--theme-text)]">
          {toast}
        </div>
      )}
    </div>
  )
}
