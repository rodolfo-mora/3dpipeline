import { Grid3x3 } from 'lucide-react'
import { useState } from 'react'
import { REGION_IDS, clampRegion } from '../lib/constants'
import { usePipelineStore } from '../store/usePipelineStore'

export function RegionsControl() {
  const activeRegion = clampRegion(usePipelineStore((state) => state.activeRegion))
  const jumpToRegion = usePipelineStore((state) => state.jumpToRegion)
  const [open, setOpen] = useState(false)

  return (
    <div className="absolute bottom-3 right-3 z-30 flex flex-col items-end gap-1.5">
      {open && (
        <div className="rounded-[7px] border border-[var(--theme-border)] bg-[var(--theme-surface)] p-1.5 shadow-lg">
          <div className="mb-1 px-0.5 font-mono text-[8px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">
            Jump to region
          </div>
          <div className="grid grid-cols-3 gap-1">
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
                  className={`h-7 w-7 rounded-[5px] border font-mono text-[10px] ${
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
      )}
      <button
        type="button"
        aria-expanded={open}
        title="Jump to a canvas region and place nodes there"
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex items-center gap-1 rounded-[5px] border px-2 py-1 font-mono text-[10px] shadow-lg ${
          open
            ? 'border-[var(--theme-accent)] bg-[color-mix(in_srgb,var(--theme-panel)_94%,transparent)] text-[var(--theme-accent)]'
            : 'border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-panel)_94%,transparent)] text-[var(--theme-text)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
        }`}
      >
        <Grid3x3 size={12} />
        Regions {activeRegion}
      </button>
    </div>
  )
}
