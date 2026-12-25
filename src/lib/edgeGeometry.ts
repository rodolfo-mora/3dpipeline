import { GRID_Y, clampLabelPosition, clampWorldCoord } from './constants'
import type { EdgeConfig, NodeConfig, Vec3 } from '../types/pipeline'

export const FREE_EDGE_END = ''
export const EDGE_ATTACH_DISTANCE = 1.15
export const CURVE_OFFSET_LIMIT = 16

export type EdgeHandle = 'source' | 'curve' | 'target'
export type AttachMetric = '3d' | 'floor'

export function isFreeEdgeEnd(nodeId: string | undefined): boolean {
  return !nodeId
}

export function clampCurveOffset(offset: Vec3): Vec3 {
  return [
    Math.min(CURVE_OFFSET_LIMIT, Math.max(-CURVE_OFFSET_LIMIT, offset[0])),
    Math.min(CURVE_OFFSET_LIMIT, Math.max(-CURVE_OFFSET_LIMIT, offset[1])),
    Math.min(CURVE_OFFSET_LIMIT, Math.max(-CURVE_OFFSET_LIMIT, offset[2])),
  ]
}

export function clampEdgePoint(position: Vec3): Vec3 {
  return clampLabelPosition([
    clampWorldCoord(position[0]),
    Math.min(8, Math.max(GRID_Y + 0.2, position[1])),
    clampWorldCoord(position[2]),
  ])
}

export function nodePositionOf(
  nodes: NodeConfig[],
  nodeId: string,
  live?: Record<string, Vec3>,
): Vec3 | null {
  if (!nodeId) return null
  const livePosition = live?.[nodeId]
  if (livePosition) return livePosition
  return nodes.find((node) => node.id === nodeId)?.position ?? null
}

export function resolveEdgeEnd(
  edge: EdgeConfig,
  end: 'source' | 'target',
  nodes: NodeConfig[],
  live?: Record<string, Vec3>,
): Vec3 | null {
  const nodeId = end === 'source' ? edge.source : edge.target
  if (nodeId) return nodePositionOf(nodes, nodeId, live)
  const point = end === 'source' ? edge.sourcePoint : edge.targetPoint
  return point ? clampEdgePoint(point) : null
}

export function edgeCurveControl(start: Vec3, end: Vec3, curveOffset: Vec3): Vec3 {
  return [
    (start[0] + end[0]) / 2 + curveOffset[0],
    (start[1] + end[1]) / 2 + curveOffset[1],
    (start[2] + end[2]) / 2 + curveOffset[2],
  ]
}

export function quadraticPoint(start: Vec3, control: Vec3, end: Vec3, t: number): Vec3 {
  const inverse = 1 - t
  return [
    inverse * inverse * start[0] + 2 * inverse * t * control[0] + t * t * end[0],
    inverse * inverse * start[1] + 2 * inverse * t * control[1] + t * t * end[1],
    inverse * inverse * start[2] + 2 * inverse * t * control[2] + t * t * end[2],
  ]
}

export function edgeCurveGeometry(
  edge: EdgeConfig,
  nodes: NodeConfig[],
  live?: Record<string, Vec3>,
): { start: Vec3; end: Vec3; control: Vec3; mid: Vec3 } | null {
  const start = resolveEdgeEnd(edge, 'source', nodes, live)
  const end = resolveEdgeEnd(edge, 'target', nodes, live)
  if (!start || !end) return null
  const control = edgeCurveControl(start, end, edge.curveOffset)
  return {
    start,
    end,
    control,
    mid: quadraticPoint(start, control, end, 0.5),
  }
}

export function curveOffsetFromMidpoint(start: Vec3, end: Vec3, midpoint: Vec3): Vec3 {
  const control: Vec3 = [
    2 * midpoint[0] - 0.5 * start[0] - 0.5 * end[0],
    2 * midpoint[1] - 0.5 * start[1] - 0.5 * end[1],
    2 * midpoint[2] - 0.5 * start[2] - 0.5 * end[2],
  ]
  return clampCurveOffset([
    control[0] - (start[0] + end[0]) / 2,
    control[1] - (start[1] + end[1]) / 2,
    control[2] - (start[2] + end[2]) / 2,
  ])
}

export function edgeTouchesNode(edge: Pick<EdgeConfig, 'source' | 'target'>, nodeId: string): boolean {
  return Boolean(nodeId) && (edge.source === nodeId || edge.target === nodeId)
}

export function edgeEndLabel(
  edge: EdgeConfig,
  end: 'source' | 'target',
  nodes: NodeConfig[],
): string {
  const nodeId = end === 'source' ? edge.source : edge.target
  if (!nodeId) return 'Canvas'
  return nodes.find((node) => node.id === nodeId)?.label ?? nodeId
}

export function edgeDisplayName(edge: EdgeConfig, nodes: NodeConfig[]): string {
  return `${edgeEndLabel(edge, 'source', nodes)} → ${edgeEndLabel(edge, 'target', nodes)}`
}

export function nearestAttachNode(
  position: Vec3,
  nodes: NodeConfig[],
  options: {
    excludeIds?: string[]
    live?: Record<string, Vec3>
    maxDistance?: number
    metric?: AttachMetric
  } = {},
): NodeConfig | null {
  const maxDistance = options.maxDistance ?? EDGE_ATTACH_DISTANCE
  const floor = options.metric === 'floor'
  let best: NodeConfig | null = null
  let bestDistance = maxDistance
  for (const node of nodes) {
    if (options.excludeIds?.includes(node.id)) continue
    const nodePosition = options.live?.[node.id] ?? node.position
    const distance = floor
      ? Math.hypot(position[0] - nodePosition[0], position[2] - nodePosition[2])
      : Math.hypot(
          position[0] - nodePosition[0],
          position[1] - nodePosition[1],
          position[2] - nodePosition[2],
        )
    if (distance <= bestDistance) {
      best = node
      bestDistance = distance
    }
  }
  return best
}

export function setEdgeEnd(
  edge: EdgeConfig,
  end: 'source' | 'target',
  nodeId: string | null,
  point: Vec3,
): EdgeConfig {
  if (end === 'source') {
    if (nodeId) {
      const { sourcePoint: _sourcePoint, ...rest } = edge
      return { ...rest, source: nodeId }
    }
    return { ...edge, source: FREE_EDGE_END, sourcePoint: clampEdgePoint(point) }
  }
  if (nodeId) {
    const { targetPoint: _targetPoint, ...rest } = edge
    return { ...rest, target: nodeId }
  }
  return { ...edge, target: FREE_EDGE_END, targetPoint: clampEdgePoint(point) }
}

export function settleEdgeEnd(
  edge: EdgeConfig,
  end: 'source' | 'target',
  point: Vec3,
  nodes: NodeConfig[],
  live?: Record<string, Vec3>,
  metric: AttachMetric = '3d',
): EdgeConfig {
  const otherId = end === 'source' ? edge.target : edge.source
  const attached = nearestAttachNode(point, nodes, {
    excludeIds: otherId ? [otherId] : [],
    live,
    metric,
  })
  return setEdgeEnd(edge, end, attached?.id ?? null, point)
}

export function detachNodeFromEdges(edges: EdgeConfig[], node: NodeConfig): EdgeConfig[] {
  return edges.map((edge) => {
    let next = edge
    if (edge.source === node.id) next = setEdgeEnd(next, 'source', null, node.position)
    if (edge.target === node.id) next = setEdgeEnd(next, 'target', null, node.position)
    return next
  })
}

export function normalizeEdgeGeometry(edge: EdgeConfig): EdgeConfig {
  const curveOffset = clampCurveOffset(edge.curveOffset)
  let next: EdgeConfig = { ...edge, curveOffset }
  if (isFreeEdgeEnd(next.source)) {
    next = {
      ...next,
      source: FREE_EDGE_END,
      sourcePoint: clampEdgePoint(next.sourcePoint ?? [0, 0.2, 0]),
    }
  } else if (next.sourcePoint) {
    const { sourcePoint: _sourcePoint, ...rest } = next
    next = rest
  }
  if (isFreeEdgeEnd(next.target)) {
    next = {
      ...next,
      target: FREE_EDGE_END,
      targetPoint: clampEdgePoint(next.targetPoint ?? [2, 0.2, 0]),
    }
  } else if (next.targetPoint) {
    const { targetPoint: _targetPoint, ...rest } = next
    next = rest
  }
  return next
}

export function sampleEdgeCurve(
  start: Vec3,
  control: Vec3,
  end: Vec3,
  steps = 24,
): Vec3[] {
  const points: Vec3[] = []
  for (let index = 0; index <= steps; index += 1) {
    points.push(quadraticPoint(start, control, end, index / steps))
  }
  return points
}
