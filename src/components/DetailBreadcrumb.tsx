import { usePipelineStore } from '../store/usePipelineStore'

export function DetailBreadcrumb({ stacked = false }: { stacked?: boolean }) {
  const detailNodeId = usePipelineStore((state) => state.detailNodeId)
  const parentNodes = usePipelineStore((state) => state.parentNodes)
  const leaveDetailView = usePipelineStore((state) => state.leaveDetailView)
  if (!detailNodeId) return null
  const host = parentNodes.find((node) => node.id === detailNodeId)
  return (
    <div className={`pointer-events-auto flex max-w-[min(92vw,360px)] items-center gap-2 rounded-[6px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-panel)_94%,transparent)] px-2 py-1.5 shadow-lg ${
      stacked ? '' : 'absolute left-3 top-3 z-30'
    }`}>
      <button
        type="button"
        onClick={leaveDetailView}
        className="rounded-[5px] border border-[var(--theme-accent)] px-2 py-1 font-mono text-[10px] text-[var(--theme-accent)]"
      >
        Back to pipeline
      </button>
      <span className="truncate font-mono text-[10px] text-[var(--theme-muted)]">/</span>
      <span className="truncate font-mono text-[10px] text-[var(--theme-text)]">{host?.label ?? 'Detailed view'}</span>
    </div>
  )
}
