import type { EdgeConfig, NodeConfig } from '../types/pipeline'

export const ALERT_EDGE_ID = 'alert-route'
export const ALERT_COLOR = '#F27570'

export function defaultAlertEndpoints(nodes: NodeConfig[]): { sourceId: string | null; targetId: string | null } {
  if (nodes.length === 0) return { sourceId: null, targetId: null }
  const ids = new Set(nodes.map((node) => node.id))
  const ringIds = nodes.filter((node) => node.hasAlertRing).map((node) => node.id)
  const sourceId = ids.has('vm') ? 'vm' : (ringIds[0] ?? nodes[0]?.id ?? null)
  const targetId =
    ids.has('alertmanager') && sourceId !== 'alertmanager'
      ? 'alertmanager'
      : (ringIds.find((id) => id !== sourceId) ?? nodes.find((node) => node.id !== sourceId)?.id ?? null)
  return { sourceId, targetId }
}

export function resolveAlertEndpoints(
  nodes: NodeConfig[],
  sourceId: string | null | undefined,
  targetId: string | null | undefined,
): { sourceId: string | null; targetId: string | null } {
  const ids = new Set(nodes.map((node) => node.id))
  const fallback = defaultAlertEndpoints(nodes)
  const nextSource = sourceId && ids.has(sourceId) ? sourceId : fallback.sourceId
  const nextTarget =
    targetId && ids.has(targetId) && targetId !== nextSource
      ? targetId
      : fallback.targetId === nextSource
        ? (nodes.find((node) => node.id !== nextSource)?.id ?? null)
        : fallback.targetId
  return { sourceId: nextSource, targetId: nextTarget }
}

export function alertRouteEdge(sourceId: string, targetId: string): EdgeConfig {
  return {
    id: ALERT_EDGE_ID,
    source: sourceId,
    target: targetId,
    color: ALERT_COLOR,
    curveOffset: [0, 0.55, 0.2],
    packetSpeed: 0.48,
    signalTag: 'alerts',
    flowDirection: 'forward',
    lineWidth: 0.035,
    lineStyle: 'solid',
    packetSize: 0.07,
    packetShape: 'arrow',
  }
}

export function nodeShowsAlert(node: NodeConfig, sourceId: string | null, targetId: string | null): boolean {
  return Boolean(node.hasAlertRing) || node.id === sourceId || node.id === targetId
}
