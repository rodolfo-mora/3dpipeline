import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { ControlBar } from './components/ControlBar'
import { EditorPanel } from './components/EditorPanel'
import { PipelineScene2D } from './components/PipelineScene2D'
import { PipelineScene3D, type PipelineSceneHandle } from './components/PipelineScene3D'
import { SignalLegend } from './components/SignalLegend'
import { SnapHeightControl } from './components/SnapHeightControl'
import { clampEditorWidth } from './lib/constants'
import { nextFailureDelayMs } from './lib/nodeFailover'
import { applyTheme } from './lib/theme'
import { usePipelineStore } from './store/usePipelineStore'

export default function App() {
  const sceneRef = useRef<PipelineSceneHandle | null>(null)
  const viewMode = usePipelineStore((state) => state.viewMode)
  const editMode = usePipelineStore((state) => state.editMode)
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
  const randomFailures = usePipelineStore((state) => state.randomFailures)
  const failureIntervalMin = usePipelineStore((state) => state.failureIntervalMin)
  const failureIntervalMax = usePipelineStore((state) => state.failureIntervalMax)
  const advanceRandomFailure = usePipelineStore((state) => state.advanceRandomFailure)

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null
  const connectionCount = selectedNode
    ? edges.filter((edge) => edge.source === selectedNode.id || edge.target === selectedNode.id).length
    : 0

  useEffect(() => {
    applyTheme({ window: themeWindow, panel: themePanel, accent: themeAccent })
  }, [themeWindow, themePanel, themeAccent])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 2800)
    return () => window.clearTimeout(id)
  }, [toast, setToast])

  useEffect(() => {
    if (!randomFailures) return
    let timeoutId = 0
    const schedule = () => {
      timeoutId = window.setTimeout(() => {
        advanceRandomFailure()
        schedule()
      }, nextFailureDelayMs(failureIntervalMin, failureIntervalMax))
    }
    schedule()
    return () => window.clearTimeout(timeoutId)
  }, [randomFailures, failureIntervalMin, failureIntervalMax, advanceRandomFailure])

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

  return (
    <div className="relative flex h-full flex-col bg-[var(--theme-window)] text-[var(--theme-text)]">
      {toolbarVisible ? (
        <ControlBar />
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
              <div className={`pointer-events-none absolute left-3 hidden rounded-[6px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-surface)_94%,transparent)] px-2 py-1 font-mono text-[9px] text-[var(--theme-muted)] sm:block ${toolbarVisible ? 'top-3' : 'top-10'}`}>
                {viewMode === '2d'
                  ? 'Drag empty space to select · Drag a node or label to move · Alt-drag or right-drag to pan · Scroll to zoom'
                  : 'Drag empty space to select · Drag a node or label to move · Alt-drag or right-drag to orbit · Scroll to zoom'}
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
