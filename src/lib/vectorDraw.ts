import { clampEdgePoint, nearestAttachNode, type AttachMetric } from './edgeGeometry'
import type { NodeConfig, Vec3 } from '../types/pipeline'

export interface VectorDrawEnd {
  nodeId: string | null
  point: Vec3
}

export const VECTOR_DRAW_MIN_LENGTH = 0.18

export function resolveVectorDrawEnd(
  point: Vec3,
  nodes: NodeConfig[],
  pickedNodeId: string | null,
  metric: AttachMetric,
): VectorDrawEnd {
  if (pickedNodeId) {
    const node = nodes.find((entry) => entry.id === pickedNodeId)
    if (node) return { nodeId: node.id, point: [node.position[0], node.position[1], node.position[2]] }
  }
  const clamped = clampEdgePoint(point)
  const attached = nearestAttachNode(clamped, nodes, { metric })
  if (attached) {
    return { nodeId: attached.id, point: [attached.position[0], attached.position[1], attached.position[2]] }
  }
  return { nodeId: null, point: clamped }
}

export function vectorDrawEndsMatch(start: VectorDrawEnd, end: VectorDrawEnd): boolean {
  if (start.nodeId && end.nodeId) return start.nodeId === end.nodeId
  return (
    Math.hypot(start.point[0] - end.point[0], start.point[1] - end.point[1], start.point[2] - end.point[2]) <
    VECTOR_DRAW_MIN_LENGTH
  )
}
