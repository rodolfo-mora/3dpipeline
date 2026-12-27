import type { EdgeConfig, NodeConfig, NodeKind } from '../types/pipeline'
import { NODE_KINDS } from '../types/pipeline'

export const FAILED_NODE_OPACITY = 0.28
export const STANDBY_NODE_OPACITY = 0.34
export const DEFAULT_FAILURE_INTERVAL_MIN = 5
export const DEFAULT_FAILURE_INTERVAL_MAX = 12
export const MIN_FAILURE_INTERVAL = 2
export const MAX_FAILURE_INTERVAL = 30
export const FAILED_NODE_COLOR = '#F27570'

export function isNodeKind(value: unknown): value is NodeKind {
  return typeof value === 'string' && (NODE_KINDS as readonly string[]).includes(value)
}

export function isFailoverNode(node: Pick<NodeConfig, 'kind'>): boolean {
  return node.kind === 'failover'
}

export function primaryNodes(nodes: NodeConfig[]): NodeConfig[] {
  return nodes.filter((node) => !isFailoverNode(node))
}

export function clampFailureInterval(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_FAILURE_INTERVAL_MIN
  return Math.min(MAX_FAILURE_INTERVAL, Math.max(MIN_FAILURE_INTERVAL, Math.round(value)))
}

export function normalizeFailureIntervalRange(
  minValue: number | undefined,
  maxValue: number | undefined,
): { failureIntervalMin: number; failureIntervalMax: number } {
  const failureIntervalMin = clampFailureInterval(minValue ?? DEFAULT_FAILURE_INTERVAL_MIN)
  const failureIntervalMax = clampFailureInterval(maxValue ?? DEFAULT_FAILURE_INTERVAL_MAX)
  return failureIntervalMin <= failureIntervalMax
    ? { failureIntervalMin, failureIntervalMax }
    : { failureIntervalMin: failureIntervalMax, failureIntervalMax: failureIntervalMin }
}

export function nextFailureDelayMs(minSeconds: number, maxSeconds: number): number {
  const range = normalizeFailureIntervalRange(minSeconds, maxSeconds)
  const span = range.failureIntervalMax - range.failureIntervalMin
  const seconds = range.failureIntervalMin + Math.random() * span
  return Math.round(seconds * 1000)
}

export function defaultFailNodeId(nodes: NodeConfig[]): string | null {
  if (nodes.some((node) => node.id === 'vl')) return 'vl'
  return primaryNodes(nodes)[0]?.id ?? nodes[0]?.id ?? null
}

export function resolveFailNodeId(nodes: NodeConfig[], failNodeId: string | null | undefined): string | null {
  if (failNodeId && nodes.some((node) => node.id === failNodeId)) return failNodeId
  return defaultFailNodeId(nodes)
}

export function pruneFailedNodeIds(ids: string[] | undefined, nodes: NodeConfig[]): string[] {
  if (!ids?.length) return []
  const nodeIds = new Set(nodes.map((node) => node.id))
  return [...new Set(ids.filter((id) => nodeIds.has(id)))]
}

export function nodeIsFailed(nodeId: string, failedNodeIds: string[]): boolean {
  return failedNodeIds.includes(nodeId)
}

export function pickRandomFailureTarget(nodes: NodeConfig[], failedNodeIds: string[]): string | null {
  const available = primaryNodes(nodes).filter((node) => !failedNodeIds.includes(node.id))
  const pool = available.length > 0 ? available : primaryNodes(nodes)
  if (pool.length === 0) return null
  return pool[Math.floor(Math.random() * pool.length)]?.id ?? null
}

export function watchedIds(item: { failoverFor?: string; failoverForIds?: string[] }): string[] {
  const ids = item.failoverForIds?.length ? item.failoverForIds : item.failoverFor ? [item.failoverFor] : []
  return [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))]
}

export function failoverNodeIsActive(
  node: NodeConfig,
  _nodes: NodeConfig[],
  edges: EdgeConfig[],
  failedNodeIds: string[],
  interruptedEdgeIds: string[],
): boolean {
  if (!isFailoverNode(node) || nodeIsFailed(node.id, failedNodeIds)) return false
  if (watchedIds(node).some((id) => nodeIsFailed(id, failedNodeIds))) return true
  return edges.some((edge) => {
    if (edge.kind !== 'failover') return false
    if (edge.source !== node.id && edge.target !== node.id) return false
    return watchedIds(edge).some((watchId) => {
      const primary = edges.find((entry) => entry.id === watchId)
      if (!primary || primary.kind === 'failover') return false
      return (
        interruptedEdgeIds.includes(primary.id) ||
        nodeIsFailed(primary.source, failedNodeIds) ||
        nodeIsFailed(primary.target, failedNodeIds)
      )
    })
  })
}

export function nodeIsStandbyFailover(
  node: NodeConfig,
  nodes: NodeConfig[],
  edges: EdgeConfig[],
  failedNodeIds: string[],
  interruptedEdgeIds: string[],
): boolean {
  return isFailoverNode(node) && !failoverNodeIsActive(node, nodes, edges, failedNodeIds, interruptedEdgeIds)
}

export function normalizeNodeFailoverFields(node: NodeConfig, nodes: NodeConfig[]): NodeConfig {
  if (!isFailoverNode(node)) {
    const { failoverFor: _failoverFor, failoverForIds: _failoverForIds, kind: _kind, ...rest } = node
    return rest
  }

  const failoverForIds = watchedIds(node).filter((watchId) => {
    const primary = nodes.find((entry) => entry.id === watchId)
    return Boolean(primary && !isFailoverNode(primary) && primary.id !== node.id)
  })

  return {
    ...node,
    kind: 'failover',
    failoverFor: failoverForIds[0],
    failoverForIds,
  }
}

export function normalizeNodes(nodes: NodeConfig[]): NodeConfig[] {
  return nodes.map((node) => normalizeNodeFailoverFields(node, nodes))
}
