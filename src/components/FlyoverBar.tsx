import { Pause, Play, Square } from 'lucide-react'
import { REGION_IDS, clampRegion } from '../lib/constants'
import { clampAnimationDuration } from '../lib/regionAnimation'
import { usePipelineStore } from '../store/usePipelineStore'

export function FlyoverBar() {
  const savedPipelineName = usePipelineStore((state) => state.savedPipelineName)
  const animationStops = usePipelineStore((state) => state.animationStops)
  const animationDuration = clampAnimationDuration(usePipelineStore((state) => state.animationDuration))
  const animationPlaying = usePipelineStore((state) => state.animationPlaying)
  const activeRegion = clampRegion(usePipelineStore((state) => state.activeRegion))
  const autoRotate = usePipelineStore((state) => state.autoRotate)
  const nodeSpin = usePipelineStore((state) => state.nodeSpin)
  const playRegionAnimation = usePipelineStore((state) => state.playRegionAnimation)
  const stopRegionAnimation = usePipelineStore((state) => state.stopRegionAnimation)
  const jumpToRegion = usePipelineStore((state) => state.jumpToRegion)
  const toggleAutoRotate = usePipelineStore((state) => state.toggleAutoRotate)
  const toggleNodeSpin = usePipelineStore((state) => state.toggleNodeSpin)
  const canPlay = animationStops.length >= 2

  return (
    <>
      <div className="pointer-events-auto absolute left-3 top-3 z-20 rounded-[8px] border border-[var(--theme-border)] bg-[color-mix(in_srgb,var(--theme-panel)_94%,transparent)] p-1.5 shadow-lg">
        <div className="mb-1 px-0.5 font-mono text-[9px] text-[var(--theme-muted)]">Region {activeRegion}</div>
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
                  : `Region ${activeRegion}`}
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
          <button
            type="button"
            onClick={toggleAutoRotate}
            title={autoRotate ? 'Pause camera auto-rotation' : 'Turn on camera auto-rotation'}
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-[5px] border px-2.5 font-mono text-[10px] ${
              autoRotate
                ? 'border-[var(--theme-border)] text-[var(--theme-text)]'
                : 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
            }`}
          >
            {autoRotate ? <Pause size={11} /> : <Play size={11} />}
            {autoRotate ? 'Stop spin' : 'Start spin'}
          </button>
          <button
            type="button"
            onClick={toggleNodeSpin}
            title={nodeSpin ? 'Pause idle node rotation' : 'Turn on idle node rotation'}
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-[5px] border px-2.5 font-mono text-[10px] ${
              nodeSpin
                ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                : 'border-[var(--theme-border)] text-[var(--theme-text)]'
            }`}
          >
            {nodeSpin ? <Pause size={11} /> : <Play size={11} />}
            {nodeSpin ? 'Stop node spin' : 'Spin nodes'}
          </button>
        </div>
      </div>
    </>
  )
}
