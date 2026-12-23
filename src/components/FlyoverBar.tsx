import { Play, Square } from 'lucide-react'
import { clampAnimationDuration } from '../lib/regionAnimation'
import { usePipelineStore } from '../store/usePipelineStore'

export function FlyoverBar() {
  const savedPipelineName = usePipelineStore((state) => state.savedPipelineName)
  const animationStops = usePipelineStore((state) => state.animationStops)
  const animationDuration = clampAnimationDuration(usePipelineStore((state) => state.animationDuration))
  const animationPlaying = usePipelineStore((state) => state.animationPlaying)
  const activeRegion = usePipelineStore((state) => state.activeRegion)
  const playRegionAnimation = usePipelineStore((state) => state.playRegionAnimation)
  const stopRegionAnimation = usePipelineStore((state) => state.stopRegionAnimation)
  const canPlay = animationStops.length >= 2

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-[8px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-panel)_94%,transparent)] px-2.5 py-1.5 shadow-lg">
        <div className="min-w-0">
          <div className="truncate font-mono text-[10px] text-[var(--theme-text)]">
            {savedPipelineName ?? 'Shared pipeline'}
          </div>
          <div className="truncate font-mono text-[9px] text-[var(--theme-muted)]">
            {animationPlaying
              ? `Flying over region ${activeRegion}`
              : canPlay
                ? animationStops.join(' → ')
                : 'No flyover path saved'}
          </div>
        </div>
        <button
          type="button"
          disabled={!animationPlaying && !canPlay}
          onClick={() => (animationPlaying ? stopRegionAnimation() : playRegionAnimation())}
          className="inline-flex h-8 items-center justify-center gap-1 rounded-[5px] border border-[var(--theme-accent)] px-2.5 font-mono text-[10px] text-[var(--theme-accent)] disabled:opacity-50"
        >
          {animationPlaying ? <Square size={11} /> : <Play size={11} />}
          {animationPlaying ? 'Stop' : canPlay ? `Play ${animationDuration}s` : 'Play'}
        </button>
      </div>
    </div>
  )
}
