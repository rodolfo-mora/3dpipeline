import { useEffect, useRef } from 'react'
import { ControlBar } from './components/ControlBar'
import { EditorPanel } from './components/EditorPanel'
import { PipelineScene3D, type PipelineSceneHandle } from './components/PipelineScene3D'
import { SignalLegend } from './components/SignalLegend'
import { ICON_MAP } from './lib/icons'
import { usePipelineStore } from './store/usePipelineStore'

export default function App() {
  const sceneRef = useRef<PipelineSceneHandle | null>(null)
  const editMode = usePipelineStore((state) => state.editMode)
  const backgroundColor = usePipelineStore((state) => state.backgroundColor)
  const selectedNodeId = usePipelineStore((state) => state.selectedNodeId)
  const nodes = usePipelineStore((state) => state.nodes)
  const edges = usePipelineStore((state) => state.edges)
  const toast = usePipelineStore((state) => state.toast)
  const setToast = usePipelineStore((state) => state.setToast)
  const alertActive = usePipelineStore((state) => state.alertActive)

  const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? null
  const connectionCount = selectedNode
    ? edges.filter((edge) => edge.source === selectedNode.id || edge.target === selectedNode.id).length
    : 0

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 2800)
    return () => window.clearTimeout(id)
  }, [toast, setToast])

  return (
    <div className="flex h-full flex-col bg-[#070c0e] text-[#EDE6D9]">
      <ControlBar sceneRef={sceneRef} />
      <div className="relative flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1 p-2 md:p-3">
          <div
            className="relative h-full overflow-hidden rounded-[10px] border border-[#2a4548]"
            style={{ background: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(backgroundColor) ? backgroundColor : '#070c0e' }}
          >
            <div className="absolute inset-0">
              <PipelineScene3D ref={sceneRef} />
              <div className="pointer-events-none absolute left-3 top-3 hidden rounded-[6px] border border-[#3a5558] bg-[rgba(10,18,20,0.94)] px-2 py-1 font-mono text-[9px] text-[#8aa0a6] sm:block">
                Drag a node to move · Drag empty space to orbit · Scroll to zoom
              </div>
              {alertActive && (
                <div className="pointer-events-none absolute right-3 top-3 rounded-full border border-[#F27570]/50 bg-[#F27570]/10 px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-[#F27570]">
                  Incident active
                </div>
              )}
            </div>

            {selectedNode && (
              <div className="absolute bottom-3 left-3 z-20 w-[min(92vw,260px)] rounded-[6px] border border-[#3a5558] bg-[rgba(10,18,20,0.94)] p-2.5">
                <div className="flex items-start gap-2">
                  <span
                    className="mt-0.5 flex h-6 w-6 items-center justify-center"
                    style={{ color: selectedNode.color }}
                  >
                    {(() => {
                      const Icon = ICON_MAP[selectedNode.icon]
                      return <Icon size={14} />
                    })()}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[11px] font-medium text-[#EDE6D9]">{selectedNode.label}</div>
                    <div className="truncate font-mono text-[10px] text-[#8aa0a6]">{selectedNode.subtitle}</div>
                    <div className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[#8aa0a6]">
                      {selectedNode.shape} · {connectionCount} links
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>

        {editMode && (
          <div className="absolute inset-y-0 right-0 z-30 h-full w-[min(100%,360px)] shrink-0 shadow-2xl md:static md:w-[340px] md:shadow-none">
            <EditorPanel />
          </div>
        )}
      </div>

      <SignalLegend />

      {toast && (
        <div className="pointer-events-none absolute bottom-12 right-4 z-40 rounded-[6px] border border-[#3a5558] bg-[rgba(10,18,20,0.94)] px-2.5 py-1.5 font-mono text-[11px] text-[#EDE6D9]">
          {toast}
        </div>
      )}
    </div>
  )
}
