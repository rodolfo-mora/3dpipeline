import { useState } from 'react'
import { minNodeY } from '../lib/constants'
import { usePipelineStore } from '../store/usePipelineStore'

export function SnapHeightControl({ compact = false }: { compact?: boolean }) {
  const nodes = usePipelineStore((state) => state.nodes)
  const selectedNodeId = usePipelineStore((state) => state.selectedNodeId)
  const selectedNodeIds = usePipelineStore((state) => state.selectedNodeIds) ?? []
  const snapSelectedToHeight = usePipelineStore((state) => state.snapSelectedToHeight)
  const nodeSize = usePipelineStore((state) => state.nodeSize)
  const primary = nodes.find((node) => node.id === selectedNodeId)
  const [height, setHeight] = useState(() => Number((primary?.position[1] ?? 0.02).toFixed(2)))

  if (selectedNodeIds.length < 2) return null

  return (
    <div className={compact ? 'mt-2' : 'space-y-2 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface)] p-3'}>
      {!compact && (
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Snap height</div>
      )}
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          min={minNodeY(nodeSize)}
          max={8}
          step={0.01}
          value={height}
          aria-label="Snap height"
          onChange={(event) => setHeight(Number(event.target.value))}
          className={`min-w-0 flex-1 rounded-md border px-2 py-1 font-mono text-[11px] outline-none ${
            compact
              ? 'border-[var(--theme-border)] bg-[var(--theme-surface)] text-[var(--theme-text)] focus:border-[var(--theme-accent)]'
              : 'border-[var(--theme-border)] bg-[var(--theme-panel)] text-[var(--theme-text)] focus:border-[var(--theme-accent)]'
          }`}
        />
        <button
          type="button"
          onClick={() => snapSelectedToHeight(height)}
          className="rounded-md bg-[var(--theme-accent)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--theme-accent-text)]"
        >
          Snap height
        </button>
      </div>
    </div>
  )
}
