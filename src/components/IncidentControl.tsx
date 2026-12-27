import { useState } from 'react'
import { MAX_INCIDENT_HOLD, MIN_INCIDENT_HOLD } from '../lib/incidents'
import { usePipelineStore } from '../store/usePipelineStore'

export function IncidentControl() {
  const incidentSteps = usePipelineStore((state) => state.incidentSteps)
  const incidentPlaying = usePipelineStore((state) => state.incidentPlaying)
  const incidentStepIndex = usePipelineStore((state) => state.incidentStepIndex)
  const addIncidentStep = usePipelineStore((state) => state.addIncidentStep)
  const removeIncidentStep = usePipelineStore((state) => state.removeIncidentStep)
  const playIncidentSequence = usePipelineStore((state) => state.playIncidentSequence)
  const stopIncidentSequence = usePipelineStore((state) => state.stopIncidentSequence)
  const [label, setLabel] = useState('')

  return (
    <div className="space-y-2">
      <p className="font-mono text-[10px] text-[var(--theme-muted)]">
        Capture the current traffic, alert, interrupt, and failure state as a step. Play walks through the saved sequence.
      </p>
      <input
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        placeholder="Step label"
        className="w-full rounded-[5px] border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
      />
      <button
        type="button"
        onClick={() => {
          addIncidentStep(label)
          setLabel('')
        }}
        className="w-full rounded-md border border-[var(--theme-border)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-text)]"
      >
        Capture current state
      </button>
      <button
        type="button"
        onClick={() => (incidentPlaying ? stopIncidentSequence() : playIncidentSequence())}
        className={`w-full rounded-md border px-2 py-1.5 font-mono text-[10px] ${
          incidentPlaying ? 'border-[#F27570] text-[#F27570]' : 'border-[var(--theme-border)] text-[var(--theme-text)]'
        }`}
      >
        {incidentPlaying ? 'Stop incidents' : 'Play incidents'}
      </button>
      {incidentSteps.length === 0 ? (
        <p className="font-mono text-[10px] text-[var(--theme-muted)]">No incident steps saved yet.</p>
      ) : (
        <ul className="space-y-1">
          {incidentSteps.map((step, index) => (
            <li
              key={step.id}
              className={`flex items-center justify-between rounded-md border px-2 py-1 font-mono text-[10px] ${
                incidentPlaying && incidentStepIndex === index
                  ? 'border-[var(--theme-accent)] text-[var(--theme-accent)]'
                  : 'border-[var(--theme-border)] text-[var(--theme-text)]'
              }`}
            >
              <span>
                {index + 1}. {step.label} · {step.holdSeconds}s
              </span>
              <button type="button" onClick={() => removeIncidentStep(step.id)} className="text-[#F27570]">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="font-mono text-[9px] text-[var(--theme-muted)]">
        Each step holds for {MIN_INCIDENT_HOLD}–{MAX_INCIDENT_HOLD} seconds. New captures use 4 seconds.
      </p>
    </div>
  )
}
