import { createId } from './ids'
import type { EdgeConfig, GroupLabel, NodeConfig, Vec3 } from '../types/pipeline'

export interface TopologyClipboard {
  nodes: NodeConfig[]
  edges: EdgeConfig[]
  groupLabels: GroupLabel[]
}

export function copySelection(
  nodes: NodeConfig[],
  edges: EdgeConfig[],
  groupLabels: GroupLabel[],
  nodeIds: string[],
  edgeId: string | null,
): TopologyClipboard | null {
  const selectedNodes = nodes.filter((node) => nodeIds.includes(node.id))
  const selectedEdges = edges.filter(
    (edge) =>
      edge.id === edgeId ||
      (selectedNodes.length > 0 &&
        ((edge.source && nodeIds.includes(edge.source)) || !edge.source) &&
        ((edge.target && nodeIds.includes(edge.target)) || !edge.target) &&
        (nodeIds.includes(edge.source) || nodeIds.includes(edge.target) || (!edge.source && !edge.target))),
  )
  const edgesToCopy =
    selectedNodes.length > 0
      ? edges.filter(
          (edge) =>
            (!edge.source || nodeIds.includes(edge.source)) &&
            (!edge.target || nodeIds.includes(edge.target)) &&
            (Boolean(edge.source) || Boolean(edge.target) || edge.id === edgeId),
        )
      : selectedEdges
  if (selectedNodes.length === 0 && edgesToCopy.length === 0) return null
  const copiedIds = new Set(selectedNodes.map((node) => node.id))
  return {
    nodes: structuredClone(selectedNodes),
    edges: structuredClone(edgesToCopy),
    groupLabels: structuredClone(groupLabels.filter((label) => label.nodeIds.some((id) => copiedIds.has(id)))),
  }
}

export function pasteClipboard(clipboard: TopologyClipboard, offset: Vec3 = [1.2, 0, 1.2]): {
  nodes: NodeConfig[]
  edges: EdgeConfig[]
  groupLabels: GroupLabel[]
} {
  const idMap = new Map<string, string>()
  const nodes = clipboard.nodes.map((node) => {
    const id = createId('node')
    idMap.set(node.id, id)
    return {
      ...structuredClone(node),
      id,
      position: [node.position[0] + offset[0], node.position[1] + offset[1], node.position[2] + offset[2]] as Vec3,
      failoverFor: node.failoverFor,
      failoverForIds: node.failoverForIds,
    }
  }).map((node) => ({
    ...node,
    failoverFor: node.failoverFor ? (idMap.get(node.failoverFor) ?? node.failoverFor) : node.failoverFor,
    failoverForIds: node.failoverForIds?.map((id) => idMap.get(id) ?? id),
  }))
  const edges = clipboard.edges.map((edge) => ({
    ...structuredClone(edge),
    id: createId('edge'),
    source: edge.source ? (idMap.get(edge.source) ?? edge.source) : '',
    target: edge.target ? (idMap.get(edge.target) ?? edge.target) : '',
    sourcePoint: edge.sourcePoint
      ? ([edge.sourcePoint[0] + offset[0], edge.sourcePoint[1] + offset[1], edge.sourcePoint[2] + offset[2]] as Vec3)
      : undefined,
    targetPoint: edge.targetPoint
      ? ([edge.targetPoint[0] + offset[0], edge.targetPoint[1] + offset[1], edge.targetPoint[2] + offset[2]] as Vec3)
      : undefined,
    failoverFor: edge.failoverFor ? (idMap.get(edge.failoverFor) ?? edge.failoverFor) : edge.failoverFor,
    failoverForIds: edge.failoverForIds?.map((id) => idMap.get(id) ?? id),
  }))
  const groupLabels = clipboard.groupLabels.map((label) => ({
    ...structuredClone(label),
    id: createId('label'),
    nodeIds: label.nodeIds.map((id) => idMap.get(id)).filter((id): id is string => Boolean(id)),
    position: [label.position[0] + offset[0], label.position[1] + offset[1], label.position[2] + offset[2]] as Vec3,
  }))
  return { nodes, edges, groupLabels }
}
