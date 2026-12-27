import { ALERT_EDGE_ID } from './alerts'
import {
  nodeIsFailed,
  nodeIsStandbyFailover,
  watchedIds,
} from './nodeFailover'
import type { EdgeConfig, EdgeKind, NodeConfig } from '../types/pipeline'
import { EDGE_KINDS } from '../types/pipeline'

export const STANDBY_FAILOVER_OPACITY = 0.28
export const INTERRUPTED_FLOW_OPACITY = 0.24
export const ACTIVE_FAILOVER_OPACITY = 0.92

export function isEdgeKind(value: unknown): value is EdgeKind {
  return typeof value === 'string' && (EDGE_KINDS as readonly string[]).includes(value)
}

export function isFailoverEdge(edge: Pick<EdgeConfig, 'kind'>): boolean {
  return edge.kind === 'failover'
}

export function primaryEdges(edges: EdgeConfig[]): EdgeConfig[] {
  return edges.filter((edge) => !isFailoverEdge(edge))
}

export function defaultInterruptEdgeId(edges: EdgeConfig[]): string | null {
  if (edges.some((edge) => edge.id === 'e-otel-vl')) return 'e-otel-vl'
  return primaryEdges(edges)[0]?.id ?? null
}

export function resolveInterruptEdgeId(edges: EdgeConfig[], interruptEdgeId: string | null | undefined): string | null {
  const primaries = primaryEdges(edges)
  if (interruptEdgeId && primaries.some((edge) => edge.id === interruptEdgeId)) return interruptEdgeId
  return defaultInterruptEdgeId(edges)
}

export function randomInterruptCandidates(edges: EdgeConfig[], interruptedEdgeIds: string[]): EdgeConfig[] {
  const available = primaryEdges(edges).filter((edge) => !interruptedEdgeIds.includes(edge.id))
  const covered = available.filter((primary) =>
    edges.some((edge) => isFailoverEdge(edge) && watchedIds(edge).includes(primary.id)),
  )
  return covered.length > 0 ? covered : available
}

export function pickRandomInterruptTarget(edges: EdgeConfig[], interruptedEdgeIds: string[]): string | null {
  const candidates = randomInterruptCandidates(edges, interruptedEdgeIds)
  if (candidates.length === 0) return null
  return candidates[Math.floor(Math.random() * candidates.length)]?.id ?? null
}

export function pruneInterruptedEdgeIds(ids: string[] | undefined, edges: EdgeConfig[]): string[] {
  if (!ids?.length) return []
  const primaryIds = new Set(primaryEdges(edges).map((edge) => edge.id))
  return [...new Set(ids.filter((id) => primaryIds.has(id)))]
}

export function edgeIsInterrupted(edgeId: string, interruptedEdgeIds: string[]): boolean {
  return interruptedEdgeIds.includes(edgeId)
}

function edgeTouchesFailedNode(edge: EdgeConfig, failedNodeIds: string[]): boolean {
  return nodeIsFailed(edge.source, failedNodeIds) || nodeIsFailed(edge.target, failedNodeIds)
}

function edgeTouchesStandbyFailover(
  edge: EdgeConfig,
  nodes: NodeConfig[],
  edges: EdgeConfig[],
  failedNodeIds: string[],
  interruptedEdgeIds: string[],
): boolean {
  const source = nodes.find((node) => node.id === edge.source)
  const target = nodes.find((node) => node.id === edge.target)
  return Boolean(
    (source && nodeIsStandbyFailover(source, nodes, edges, failedNodeIds, interruptedEdgeIds)) ||
      (target && nodeIsStandbyFailover(target, nodes, edges, failedNodeIds, interruptedEdgeIds)),
  )
}

export function failoverIsActive(
  edge: EdgeConfig,
  interruptedEdgeIds: string[],
  edges: EdgeConfig[],
  _nodes: NodeConfig[] = [],
  failedNodeIds: string[] = [],
): boolean {
  if (!isFailoverEdge(edge)) return false
  return watchedIds(edge).some((watchId) => {
    const primary = edges.find((entry) => entry.id === watchId)
    if (!primary || isFailoverEdge(primary)) return false
    return edgeIsInterrupted(primary.id, interruptedEdgeIds) || edgeTouchesFailedNode(primary, failedNodeIds)
  })
}

export function edgeCarriesPackets(
  edge: EdgeConfig,
  interruptedEdgeIds: string[],
  edges: EdgeConfig[],
  nodes: NodeConfig[] = [],
  failedNodeIds: string[] = [],
): boolean {
  if (edge.id === ALERT_EDGE_ID) return true
  if (edgeTouchesFailedNode(edge, failedNodeIds)) return false
  if (nodes.length > 0 && edgeTouchesStandbyFailover(edge, nodes, edges, failedNodeIds, interruptedEdgeIds)) {
    return false
  }
  if (edgeIsInterrupted(edge.id, interruptedEdgeIds)) return false
  if (!isFailoverEdge(edge)) return true
  return failoverIsActive(edge, interruptedEdgeIds, edges, nodes, failedNodeIds)
}

export function edgeFlowOpacity(
  edge: EdgeConfig,
  interruptedEdgeIds: string[],
  edges: EdgeConfig[],
  flowingOpacity: number,
  nodes: NodeConfig[] = [],
  failedNodeIds: string[] = [],
): number {
  if (edge.id === ALERT_EDGE_ID) return flowingOpacity
  if (edgeTouchesFailedNode(edge, failedNodeIds) || edgeIsInterrupted(edge.id, interruptedEdgeIds)) {
    return INTERRUPTED_FLOW_OPACITY
  }
  if (nodes.length > 0 && edgeTouchesStandbyFailover(edge, nodes, edges, failedNodeIds, interruptedEdgeIds)) {
    return STANDBY_FAILOVER_OPACITY
  }
  if (isFailoverEdge(edge) && !failoverIsActive(edge, interruptedEdgeIds, edges, nodes, failedNodeIds)) {
    return STANDBY_FAILOVER_OPACITY
  }
  if (isFailoverEdge(edge)) return ACTIVE_FAILOVER_OPACITY
  return flowingOpacity
}

export function edgeUsesBrokenDash(
  edge: EdgeConfig,
  interruptedEdgeIds: string[],
  edges: EdgeConfig[],
  nodes: NodeConfig[] = [],
  failedNodeIds: string[] = [],
): boolean {
  if (edge.lineStyle === 'dotted') return true
  if (edgeTouchesFailedNode(edge, failedNodeIds) || edgeIsInterrupted(edge.id, interruptedEdgeIds)) return true
  if (nodes.length > 0 && edgeTouchesStandbyFailover(edge, nodes, edges, failedNodeIds, interruptedEdgeIds)) {
    return true
  }
  return isFailoverEdge(edge) && !failoverIsActive(edge, interruptedEdgeIds, edges, nodes, failedNodeIds)
}

export function normalizeFailoverFields(edge: EdgeConfig, edges: EdgeConfig[]): EdgeConfig {
  if (!isFailoverEdge(edge)) {
    const { failoverFor: _failoverFor, failoverForIds: _failoverForIds, kind: _kind, ...rest } = edge
    return rest
  }

  const failoverForIds = watchedIds(edge).filter((watchId) => {
    const primary = edges.find((entry) => entry.id === watchId)
    return Boolean(primary && !isFailoverEdge(primary) && primary.id !== edge.id)
  })

  return {
    ...edge,
    kind: 'failover',
    failoverFor: failoverForIds[0],
    failoverForIds,
  }
}
