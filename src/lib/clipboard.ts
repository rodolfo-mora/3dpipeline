import { clampRegion, regionAt, regionCenter } from './constants'
import { createId } from './ids'
import type { EdgeConfig, GroupLabel, NodeConfig, Vec3 } from '../types/pipeline'

const SAME_REGION_PASTE_OFFSET: Vec3 = [1.2, 0, 1.2]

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

function clipboardAnchor(clipboard: TopologyClipboard): { x: number; z: number } | null {
  const points: Array<{ x: number; z: number }> = []
  for (const node of clipboard.nodes) points.push({ x: node.position[0], z: node.position[2] })
  for (const edge of clipboard.edges) {
    if (edge.sourcePoint) points.push({ x: edge.sourcePoint[0], z: edge.sourcePoint[2] })
    if (edge.targetPoint) points.push({ x: edge.targetPoint[0], z: edge.targetPoint[2] })
  }
  for (const label of clipboard.groupLabels) points.push({ x: label.position[0], z: label.position[2] })
  if (points.length === 0) return null
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    z: points.reduce((sum, point) => sum + point.z, 0) / points.length,
  }
}

export function pasteOffsetForRegion(clipboard: TopologyClipboard, destRegion: number): Vec3 {
  const destination = clampRegion(destRegion)
  const anchor = clipboardAnchor(clipboard)
  if (!anchor) return SAME_REGION_PASTE_OFFSET
  const source = regionAt(anchor.x, anchor.z)
  if (source === destination) return SAME_REGION_PASTE_OFFSET
  const from = regionCenter(source)
  const to = regionCenter(destination)
  return [to.x - from.x, 0, to.z - from.z]
}

export function pasteClipboard(clipboard: TopologyClipboard, offset: Vec3 = SAME_REGION_PASTE_OFFSET): {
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
