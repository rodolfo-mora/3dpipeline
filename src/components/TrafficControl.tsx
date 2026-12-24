import { AlertTriangle } from 'lucide-react'
import { usePipelineStore } from '../store/usePipelineStore'

export function TrafficControl() {
  const trafficMode = usePipelineStore((state) => state.trafficMode)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const alertSourceId = usePipelineStore((state) => state.alertSourceId)
  const alertTargetId = usePipelineStore((state) => state.alertTargetId)
  const nodes = usePipelineStore((state) => state.nodes)
  const toggleTrafficMode = usePipelineStore((state) => state.toggleTrafficMode)
  const toggleAlert = usePipelineStore((state) => state.toggleAlert)
  const setAlertSourceId = usePipelineStore((state) => state.setAlertSourceId)
  const setAlertTargetId = usePipelineStore((state) => state.setAlertTargetId)

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={toggleTrafficMode}
        className={`w-full rounded-md border px-2 py-1.5 font-mono text-[10px] ${
          trafficMode === 'high'
            ? 'border-[#E9BC67] text-[#E9BC67]'
            : 'border-[var(--theme-border)] text-[var(--theme-text)]'
        }`}
      >
        {trafficMode === 'high' ? 'High Load Spike' : 'Normal Traffic'}
      </button>
      <button
        type="button"
        onClick={toggleAlert}
        className={`inline-flex w-full items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 font-mono text-[10px] ${
          alertActive ? 'border-[#F27570] text-[#F27570]' : 'border-[var(--theme-border)] text-[var(--theme-text)]'
        }`}
      >
        <AlertTriangle size={12} />
        {alertActive ? 'Resolve Alert' : 'Trigger Alert'}
      </button>
      <div>
        <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">
          From
        </label>
        <select
          value={alertSourceId ?? ''}
          onChange={(event) => setAlertSourceId(event.target.value || null)}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
          aria-label="Alert source"
        >
          <option value="">Source</option>
          {nodes.map((node) => (
            <option key={node.id} value={node.id}>
              {node.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]">
          To
        </label>
        <select
          value={alertTargetId ?? ''}
          onChange={(event) => setAlertTargetId(event.target.value || null)}
          className="w-full rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
          aria-label="Alert destination"
        >
          <option value="">Destination</option>
          {nodes.map((node) => (
            <option key={node.id} value={node.id}>
              {node.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
