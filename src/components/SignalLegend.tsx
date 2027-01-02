import { useMemo } from 'react'
import { signalColor } from '../lib/constants'
import { edgeDisplayName } from '../lib/edgeGeometry'
import { usePipelineStore } from '../store/usePipelineStore'

export function SignalLegend() {
  const edges = usePipelineStore((state) => state.edges)
  const nodes = usePipelineStore((state) => state.nodes)
  const selectedSignal = usePipelineStore((state) => state.selectedSignal)
  const setSelectedSignal = usePipelineStore((state) => state.setSelectedSignal)
  const embedMode = usePipelineStore((state) => state.embedMode)
  const interruptedEdgeIds = usePipelineStore((state) => state.interruptedEdgeIds)
  const failedNodeIds = usePipelineStore((state) => state.failedNodeIds)

  const signals = useMemo(() => {
    const tags = new Set<string>()
    for (const edge of edges) {
      if (edge.signalTag.trim()) tags.add(edge.signalTag.trim())
    }
    return [...tags].sort((a, b) => a.localeCompare(b))
  }, [edges])

  const interruptedNames = interruptedEdgeIds
    .map((id) => {
      const edge = edges.find((entry) => entry.id === id)
      return edge ? edgeDisplayName(edge, nodes) : id
    })
    .join(', ')
  const failedNames = failedNodeIds
    .map((id) => nodes.find((node) => node.id === id)?.label ?? id)
    .join(', ')
  const flowNotice =
    embedMode && (interruptedNames || failedNames)
      ? `${interruptedNames ? `Interrupted: ${interruptedNames}` : ''}${
          interruptedNames && failedNames ? ' · ' : ''
        }${failedNames ? `Failed: ${failedNames}` : ''}`
      : ''

  if (signals.length === 0 && !flowNotice) return null

  return (
    <footer className="z-30 border-t border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2 md:px-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {signals.map((signal) => {
          const active = selectedSignal === signal
          const color = signalColor(signal)
          return (
            <button
              key={signal}
              type="button"
              onClick={() => setSelectedSignal(active ? null : signal)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] ${
                active
                  ? 'border-[var(--theme-accent)] text-[var(--theme-text)]'
                  : 'border-[var(--theme-border)] text-[var(--theme-muted)]'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
              {signal}
            </button>
          )
        })}
        {signals.length > 0 ? (
          <button
            type="button"
            onClick={() => setSelectedSignal(null)}
            className="rounded-full border border-[var(--theme-border)] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--theme-muted)]"
          >
            Reset
          </button>
        ) : null}
        {flowNotice ? (
          <div
            className="min-w-0 max-w-full truncate font-mono text-[9px] text-[var(--theme-muted)]"
            title={flowNotice}
          >
            {flowNotice}
          </div>
        ) : null}
      </div>
    </footer>
  )
}
