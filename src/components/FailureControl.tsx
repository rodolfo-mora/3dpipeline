import {
  MAX_FAILURE_INTERVAL,
  MIN_FAILURE_INTERVAL,
  clampFailureInterval,
} from '../lib/nodeFailover'
import { usePipelineStore } from '../store/usePipelineStore'

export function FailureControl() {
  const randomFailures = usePipelineStore((state) => state.randomFailures)
  const failureIntervalMin = clampFailureInterval(usePipelineStore((state) => state.failureIntervalMin))
  const failureIntervalMax = clampFailureInterval(usePipelineStore((state) => state.failureIntervalMax))
  const toggleRandomFailures = usePipelineStore((state) => state.toggleRandomFailures)
  const setFailureIntervalMin = usePipelineStore((state) => state.setFailureIntervalMin)
  const setFailureIntervalMax = usePipelineStore((state) => state.setFailureIntervalMax)

  return (
    <div className="space-y-2">
      <p className="font-mono text-[10px] text-[var(--theme-muted)]">
        Fail a node to stop its vectors and wake any failover node or vector watching it. Random failures wait a random
        time in this range, fail a node, then recover it on the next tick.
      </p>
      <button
        type="button"
        onClick={toggleRandomFailures}
        className={`w-full rounded-md border px-2 py-1.5 font-mono text-[10px] ${
          randomFailures
            ? 'border-[#F27570] text-[#F27570]'
            : 'border-[var(--theme-border)] text-[var(--theme-text)]'
        }`}
      >
        {randomFailures ? 'Stop failures' : 'Random failures'}
      </button>
      <div>
        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">
          Minimum seconds
        </div>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={MIN_FAILURE_INTERVAL}
            max={MAX_FAILURE_INTERVAL}
            step={1}
            value={failureIntervalMin}
            onChange={(event) => setFailureIntervalMin(Number(event.target.value))}
            className="min-w-0 flex-1"
            aria-label="Minimum failure interval"
          />
          <input
            type="number"
            min={MIN_FAILURE_INTERVAL}
            max={MAX_FAILURE_INTERVAL}
            step={1}
            value={failureIntervalMin}
            onChange={(event) => setFailureIntervalMin(Number(event.target.value))}
            className="w-12 rounded-[4px] border border-[var(--theme-border)] bg-[var(--theme-panel)] px-1 py-0.5 text-center font-mono text-[10px] text-[var(--theme-text)]"
            aria-label="Minimum failure interval in seconds"
          />
        </div>
      </div>
      <div>
        <div className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">
          Maximum seconds
        </div>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={MIN_FAILURE_INTERVAL}
            max={MAX_FAILURE_INTERVAL}
            step={1}
            value={failureIntervalMax}
            onChange={(event) => setFailureIntervalMax(Number(event.target.value))}
            className="min-w-0 flex-1"
            aria-label="Maximum failure interval"
          />
          <input
            type="number"
            min={MIN_FAILURE_INTERVAL}
            max={MAX_FAILURE_INTERVAL}
            step={1}
            value={failureIntervalMax}
            onChange={(event) => setFailureIntervalMax(Number(event.target.value))}
            className="w-12 rounded-[4px] border border-[var(--theme-border)] bg-[var(--theme-panel)] px-1 py-0.5 text-center font-mono text-[10px] text-[var(--theme-text)]"
            aria-label="Maximum failure interval in seconds"
          />
        </div>
      </div>
    </div>
  )
}
