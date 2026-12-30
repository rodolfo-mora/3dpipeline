import { REGION_COUNTS, clampRegion, regionGridSize, regionIds } from '../lib/constants'
import { usePipelineStore } from '../store/usePipelineStore'

export function RegionsControl() {
  const activeRegion = clampRegion(usePipelineStore((state) => state.activeRegion))
  const regionCount = usePipelineStore((state) => state.regionCount)
  const flyToRegion = usePipelineStore((state) => state.flyToRegion)
  const setRegionCount = usePipelineStore((state) => state.setRegionCount)
  const grid = regionGridSize(regionCount)

  return (
    <div className="space-y-2">
      <div className="font-mono text-[10px] text-[var(--theme-muted)]">Quantity</div>
      <div className="grid grid-cols-5 gap-1.5">
        {REGION_COUNTS.map((count) => {
          const selected = count === regionCount
          return (
            <button
              key={count}
              type="button"
              aria-pressed={selected}
              aria-label={`${count} regions`}
              title={`${count} regions`}
              onClick={() => setRegionCount(count)}
              className={`h-8 rounded-[5px] border font-mono text-[11px] ${
                selected
                  ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] text-[var(--theme-text)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
              }`}
            >
              {count}
            </button>
          )
        })}
      </div>
      <div className="font-mono text-[10px] text-[var(--theme-muted)]">Current region {activeRegion}</div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${grid}, minmax(0, 1fr))` }}>
        {regionIds(regionCount).map((region) => {
          const selected = region === activeRegion
          return (
            <button
              key={region}
              type="button"
              aria-pressed={selected}
              aria-label={`Region ${region}`}
              title={`Fly to region ${region}`}
              onClick={() => flyToRegion(region)}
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
