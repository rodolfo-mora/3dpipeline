import type { IncidentStep, PipelineSnapshot, TrafficMode } from '../types/pipeline'

export const MIN_INCIDENT_HOLD = 2
export const MAX_INCIDENT_HOLD = 30
export const DEFAULT_INCIDENT_HOLD = 4

export function clampIncidentHold(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_INCIDENT_HOLD
  return Math.min(MAX_INCIDENT_HOLD, Math.max(MIN_INCIDENT_HOLD, Math.round(value)))
}

export function normalizeIncidentSteps(steps: IncidentStep[] | undefined): IncidentStep[] {
  if (!steps?.length) return []
  return steps.map((step, index) => ({
    id: step.id || `incident-${index + 1}`,
    label: step.label.trim() || `Step ${index + 1}`,
    holdSeconds: clampIncidentHold(step.holdSeconds),
    trafficMode: step.trafficMode === 'high' ? 'high' : 'normal',
    alertActive: Boolean(step.alertActive),
    alertSourceId: step.alertSourceId ?? null,
    alertTargetId: step.alertTargetId ?? null,
    interruptedEdgeIds: [...new Set(step.interruptedEdgeIds ?? [])],
    failedNodeIds: [...new Set(step.failedNodeIds ?? [])],
  }))
}

export function captureIncidentStep(
  snapshot: Pick<
    PipelineSnapshot,
    'trafficMode' | 'alertActive' | 'alertSourceId' | 'alertTargetId' | 'interruptedEdgeIds' | 'failedNodeIds'
  >,
  label: string,
  holdSeconds = DEFAULT_INCIDENT_HOLD,
): IncidentStep {
  return {
    id: `incident-${Date.now().toString(36)}`,
    label: label.trim() || 'Incident step',
    holdSeconds: clampIncidentHold(holdSeconds),
    trafficMode: (snapshot.trafficMode ?? 'normal') as TrafficMode,
    alertActive: Boolean(snapshot.alertActive),
    alertSourceId: snapshot.alertSourceId ?? null,
    alertTargetId: snapshot.alertTargetId ?? null,
    interruptedEdgeIds: [...(snapshot.interruptedEdgeIds ?? [])],
    failedNodeIds: [...(snapshot.failedNodeIds ?? [])],
  }
}
