import {
  MAX_FAILURE_INTERVAL,
  MIN_FAILURE_INTERVAL,
  clampFailureInterval,
} from '../lib/nodeFailover'
import { usePipelineStore } from '../store/usePipelineStore'

export function RandomInterruptControl() {
  const randomInterrupts = usePipelineStore((state) => state.randomInterrupts)
  const failureIntervalMin = clampFailureInterval(usePipelineStore((state) => state.failureIntervalMin))
  const failureIntervalMax = clampFailureInterval(usePipelineStore((state) => state.failureIntervalMax))
  const randomNodeFailures = usePipelineStore((state) => state.randomNodeFailures)
  const toggleRandomInterrupts = usePipelineStore((state) => state.toggleRandomInterrupts)
  const toggleRandomNodeFailures = usePipelineStore((state) => state.toggleRandomNodeFailures)
  const setFailureIntervalMin = usePipelineStore((state) => state.setFailureIntervalMin)
  const setFailureIntervalMax = usePipelineStore((state) => state.setFailureIntervalMax)

  return (
    <div className="space-y-2">
      <p className="font-mono text-[10px] text-[var(--theme-muted)]">
        Random interrupts wait a random time in this range, stop a primary vector, then restore it on the next tick.
        Vectors with a failover path are preferred. Random node failures use the same range and fail one primary node
        at a time.
      </p>
      <button
        type="button"
        onClick={toggleRandomInterrupts}
        className={`w-full rounded-md border px-2 py-1.5 font-mono text-[10px] ${
          randomInterrupts
            ? 'border-[#E9BC67] text-[#E9BC67]'
            : 'border-[var(--theme-border)] text-[var(--theme-text)]'
        }`}
      >
        {randomInterrupts ? 'Stop interrupts' : 'Random interrupts'}
      </button>
      <button
        type="button"
        onClick={toggleRandomNodeFailures}
        className={`w-full rounded-md border px-2 py-1.5 font-mono text-[10px] ${
          randomNodeFailures
            ? 'border-[#F27570] text-[#F27570]'
            : 'border-[var(--theme-border)] text-[var(--theme-text)]'
        }`}
      >
        {randomNodeFailures ? 'Stop node failures' : 'Random node failures'}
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
            aria-label="Minimum interrupt interval"
          />
          <input
            type="number"
            min={MIN_FAILURE_INTERVAL}
            max={MAX_FAILURE_INTERVAL}
            step={1}
            value={failureIntervalMin}
            onChange={(event) => setFailureIntervalMin(Number(event.target.value))}
            className="w-12 rounded-[4px] border border-[var(--theme-border)] bg-[var(--theme-panel)] px-1 py-0.5 text-center font-mono text-[10px] text-[var(--theme-text)]"
            aria-label="Minimum interrupt interval in seconds"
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
            aria-label="Maximum interrupt interval"
          />
          <input
            type="number"
            min={MIN_FAILURE_INTERVAL}
            max={MAX_FAILURE_INTERVAL}
            step={1}
            value={failureIntervalMax}
            onChange={(event) => setFailureIntervalMax(Number(event.target.value))}
            className="w-12 rounded-[4px] border border-[var(--theme-border)] bg-[var(--theme-panel)] px-1 py-0.5 text-center font-mono text-[10px] text-[var(--theme-text)]"
            aria-label="Maximum interrupt interval in seconds"
          />
        </div>
      </div>
    </div>
  )
}
