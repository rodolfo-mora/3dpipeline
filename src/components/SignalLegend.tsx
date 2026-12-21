import { useMemo } from 'react'
import { signalColor } from '../lib/constants'
import { usePipelineStore } from '../store/usePipelineStore'

export function SignalLegend() {
  const edges = usePipelineStore((state) => state.edges)
  const selectedSignal = usePipelineStore((state) => state.selectedSignal)
  const setSelectedSignal = usePipelineStore((state) => state.setSelectedSignal)

  const signals = useMemo(() => {
    const tags = new Set<string>()
    for (const edge of edges) {
      if (edge.signalTag.trim()) tags.add(edge.signalTag.trim())
    }
    return [...tags].sort((a, b) => a.localeCompare(b))
  }, [edges])

  if (signals.length === 0) return null

  return (
    <footer className="z-30 border-t border-[#2a4548] bg-[#122022] px-3 py-2 md:px-4">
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
                  ? 'border-[#69BFE0] text-[#EDE6D9]'
                  : 'border-[#3a5558] text-[#8aa0a6]'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
              {signal}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => setSelectedSignal(null)}
          className="rounded-full border border-[#3a5558] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[#8aa0a6]"
        >
          Reset
        </button>
      </div>
    </footer>
  )
}
