import { useState } from 'react'
import { MIN_NODE_Y } from '../lib/constants'
import { usePipelineStore } from '../store/usePipelineStore'

export function SnapHeightControl({ compact = false }: { compact?: boolean }) {
  const nodes = usePipelineStore((state) => state.nodes)
  const selectedNodeId = usePipelineStore((state) => state.selectedNodeId)
  const selectedNodeIds = usePipelineStore((state) => state.selectedNodeIds) ?? []
  const snapSelectedToHeight = usePipelineStore((state) => state.snapSelectedToHeight)
  const primary = nodes.find((node) => node.id === selectedNodeId)
  const [height, setHeight] = useState(() => Number((primary?.position[1] ?? 0.02).toFixed(2)))

  if (selectedNodeIds.length < 2) return null

  return (
    <div className={compact ? 'mt-2' : 'space-y-2 rounded-lg border border-[#2c2c35] bg-[#121214] p-3'}>
      {!compact && (
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">Snap height</div>
      )}
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          min={MIN_NODE_Y}
          max={8}
          step={0.01}
          value={height}
          aria-label="Snap height"
          onChange={(event) => setHeight(Number(event.target.value))}
          className={`min-w-0 flex-1 rounded-md border px-2 py-1 font-mono text-xs outline-none ${
            compact
              ? 'border-[#3a5558] bg-[#0d181a] text-[#EDE6D9] focus:border-sky-400'
              : 'border-[#2c2c35] bg-[#1a1a1f] text-zinc-100 focus:border-sky-400'
          }`}
        />
        <button
          type="button"
          onClick={() => snapSelectedToHeight(height)}
          className="rounded-md bg-[#38bdf8] px-2 py-1 font-mono text-[10px] font-semibold text-[#0d0d10]"
        >
          Snap height
        </button>
      </div>
    </div>
  )
}
