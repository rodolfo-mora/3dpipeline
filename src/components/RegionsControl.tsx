import { REGION_IDS, clampRegion } from '../lib/constants'
import { usePipelineStore } from '../store/usePipelineStore'

export function RegionsControl() {
  const activeRegion = clampRegion(usePipelineStore((state) => state.activeRegion))
  const jumpToRegion = usePipelineStore((state) => state.jumpToRegion)

  return (
    <div className="space-y-2">
      <div className="font-mono text-[10px] text-[var(--theme-muted)]">Current region {activeRegion}</div>
      <div className="grid grid-cols-3 gap-1.5">
        {REGION_IDS.map((region) => {
          const selected = region === activeRegion
          return (
            <button
              key={region}
              type="button"
              aria-pressed={selected}
              aria-label={`Region ${region}`}
              title={`Jump to region ${region}`}
              onClick={() => jumpToRegion(region)}
              className={`h-8 rounded-[5px] border font-mono text-[11px] ${
                selected
                  ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] text-[var(--theme-text)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
              }`}
            >
              {region}
            </button>
          )
        })}
      </div>
    </div>
  )
}
