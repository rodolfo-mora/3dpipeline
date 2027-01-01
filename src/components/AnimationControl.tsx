import { Play, Square, Trash2, Undo2 } from 'lucide-react'
import { clampRegion, regionGridSize, regionIds } from '../lib/constants'
import {
  MAX_ANIMATION_DURATION,
  MAX_ANIMATION_STOPS,
  MIN_ANIMATION_DURATION,
  clampAnimationDuration,
} from '../lib/regionAnimation'
import { usePipelineStore } from '../store/usePipelineStore'

export function AnimationControl() {
  const activeRegion = clampRegion(usePipelineStore((state) => state.activeRegion))
  const regionCount = usePipelineStore((state) => state.regionCount)
  const animationStops = usePipelineStore((state) => state.animationStops)
  const grid = regionGridSize(regionCount)
  const animationLoop = usePipelineStore((state) => state.animationLoop)
  const animationSpin = usePipelineStore((state) => state.animationSpin)
  const animationDuration = clampAnimationDuration(usePipelineStore((state) => state.animationDuration))
  const animationPlaying = usePipelineStore((state) => state.animationPlaying)
  const addAnimationStop = usePipelineStore((state) => state.addAnimationStop)
  const removeAnimationStop = usePipelineStore((state) => state.removeAnimationStop)
  const removeLastAnimationStop = usePipelineStore((state) => state.removeLastAnimationStop)
  const clearAnimationStops = usePipelineStore((state) => state.clearAnimationStops)
  const setAnimationLoop = usePipelineStore((state) => state.setAnimationLoop)
  const setAnimationSpin = usePipelineStore((state) => state.setAnimationSpin)
  const setAnimationDuration = usePipelineStore((state) => state.setAnimationDuration)
  const playRegionAnimation = usePipelineStore((state) => state.playRegionAnimation)
  const stopRegionAnimation = usePipelineStore((state) => state.stopRegionAnimation)
  const detailNodeId = usePipelineStore((state) => state.detailNodeId)
  const duration = animationStops.length >= 2 ? animationDuration : 0
  const pathRegions = new Set(animationStops)

  if (detailNodeId) {
    return (
      <p className="font-mono text-[10px] text-[var(--theme-muted)]">
        Region animation stays on the parent map. Leave the detailed view to edit or play the path.
      </p>
    )
  }

  return (
    <div className="space-y-2">
      <div className="min-h-8 rounded-[5px] border border-[var(--theme-border)] px-2 py-1.5">
        {animationPlaying ? (
          <div className="font-mono text-[10px] text-[var(--theme-text)]">Playing region {activeRegion}</div>
        ) : animationStops.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {animationStops.map((region, index) => (
              <span key={`${index}-${region}`} className="inline-flex items-center gap-1">
                {index > 0 && <span className="font-mono text-[10px] text-[var(--theme-muted)]">→</span>}
                <button
                  type="button"
                  aria-label={`Remove stop ${index + 1}, region ${region}`}
                  title={`Remove region ${region} from the path`}
                  disabled={animationPlaying}
                  onClick={() => removeAnimationStop(index)}
                  className="h-6 min-w-6 rounded-[4px] border border-[var(--theme-accent)] px-1.5 font-mono text-[10px] text-[var(--theme-accent)] disabled:opacity-50"
                >
                  {region}
                </button>
              </span>
            ))}
          </div>
        ) : (
          <div className="font-mono text-[10px] text-[var(--theme-text)]">Click regions in visit order</div>
        )}
      </div>
      <div className="font-mono text-[10px] text-[var(--theme-muted)]">
        {animationStops.length === 0
          ? `Add up to ${MAX_ANIMATION_STOPS} regions. Play needs at least two.`
          : `${animationStops.length} region${animationStops.length === 1 ? '' : 's'} in visit order. Keep adding more.`}
      </div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${grid}, minmax(0, 1fr))` }}>
        {regionIds(regionCount).map((region) => (
          <button
            key={region}
            type="button"
            aria-label={`Add region ${region} to animation`}
            title={`Add region ${region}`}
            disabled={animationPlaying}
            onClick={() => addAnimationStop(region)}
            className={`h-8 rounded-[5px] border font-mono text-[11px] ${
              region === activeRegion
                ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                : pathRegions.has(region)
                  ? 'border-[var(--theme-accent)]/60 text-[var(--theme-text)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] text-[var(--theme-text)] hover:border-[var(--theme-accent)] hover:text-[var(--theme-accent)]'
            } disabled:opacity-50`}
          >
            {region}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5">
        <button
          type="button"
          title="Remove the last region from the path"
          disabled={animationPlaying || animationStops.length === 0}
          onClick={removeLastAnimationStop}
          className="inline-flex h-8 flex-1 items-center justify-center rounded-[5px] border border-[var(--theme-border)] text-[var(--theme-text)] disabled:opacity-50"
        >
          <Undo2 size={12} />
        </button>
        <button
          type="button"
          title="Clear the animation path"
          disabled={animationPlaying || animationStops.length === 0}
          onClick={clearAnimationStops}
          className="inline-flex h-8 flex-1 items-center justify-center rounded-[5px] border border-[var(--theme-border)] text-[var(--theme-text)] disabled:opacity-50"
        >
          <Trash2 size={12} />
        </button>
        <button
          type="button"
          title={animationLoop ? 'Loop is on' : 'Loop is off'}
          aria-pressed={animationLoop}
          disabled={animationPlaying}
          onClick={() => setAnimationLoop(!animationLoop)}
          className={`h-8 flex-1 rounded-[5px] border font-mono text-[10px] disabled:opacity-50 ${
            animationLoop
              ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
              : 'border-[var(--theme-border)] text-[var(--theme-text)]'
          }`}
        >
          Loop
        </button>
        <button
          type="button"
          title={animationSpin ? 'Camera spin continues during animation' : 'Camera spin pauses during animation'}
          aria-pressed={animationSpin}
          onClick={() => setAnimationSpin(!animationSpin)}
          className={`h-8 flex-1 rounded-[5px] border font-mono text-[10px] ${
            animationSpin
              ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
              : 'border-[var(--theme-border)] text-[var(--theme-text)]'
          }`}
        >
          Spin
        </button>
      </div>
      <div>
        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">Length</div>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={MIN_ANIMATION_DURATION}
            max={MAX_ANIMATION_DURATION}
            step={1}
            value={animationDuration}
            disabled={animationPlaying}
            onChange={(event) => setAnimationDuration(Number(event.target.value))}
            className="min-w-0 flex-1"
            aria-label="Animation length"
          />
          <input
            type="number"
            min={MIN_ANIMATION_DURATION}
            max={MAX_ANIMATION_DURATION}
            step={1}
            value={animationDuration}
            disabled={animationPlaying}
            onChange={(event) => setAnimationDuration(Number(event.target.value))}
            className="w-14 rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)] disabled:opacity-50"
            aria-label="Animation length in seconds"
          />
        </div>
      </div>
      <button
        type="button"
        title={animationPlaying ? 'Stop the camera animation' : 'Play the camera path across regions'}
        disabled={!animationPlaying && animationStops.length < 2}
        onClick={() => (animationPlaying ? stopRegionAnimation() : playRegionAnimation())}
        className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-[5px] border border-[var(--theme-accent)] font-mono text-[10px] text-[var(--theme-accent)] disabled:opacity-50"
      >
        {animationPlaying ? <Square size={11} /> : <Play size={11} />}
        {animationPlaying ? 'Stop' : duration > 0 ? `Play ${duration}s` : 'Play'}
      </button>
    </div>
  )
}
