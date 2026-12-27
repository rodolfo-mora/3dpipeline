import { clampNodePosition } from './constants'
import type { NodeConfig, Vec3 } from '../types/pipeline'

export type AlignMode = 'min' | 'center' | 'max'
export type FloorAxis = 'x' | 'z'

function axisIndex(axis: FloorAxis): 0 | 2 {
  return axis === 'x' ? 0 : 2
}

export function alignNodes(nodes: NodeConfig[], ids: string[], axis: FloorAxis, mode: AlignMode, nodeSize: number): NodeConfig[] {
  const selected = nodes.filter((node) => ids.includes(node.id))
  if (selected.length < 2) return nodes
  const index = axisIndex(axis)
  const values = selected.map((node) => node.position[index])
  const target =
    mode === 'min' ? Math.min(...values) : mode === 'max' ? Math.max(...values) : values.reduce((sum, value) => sum + value, 0) / values.length
  return nodes.map((node) => {
    if (!ids.includes(node.id)) return node
    const position: Vec3 = [...node.position]
    position[index] = target
    return { ...node, position: clampNodePosition(position, nodeSize) }
  })
}

export function distributeNodes(nodes: NodeConfig[], ids: string[], axis: FloorAxis, nodeSize: number): NodeConfig[] {
  const selected = nodes.filter((node) => ids.includes(node.id))
  if (selected.length < 3) return nodes
  const index = axisIndex(axis)
  const ordered = [...selected].sort((a, b) => a.position[index] - b.position[index])
  const start = ordered[0]?.position[index] ?? 0
  const end = ordered[ordered.length - 1]?.position[index] ?? start
  const step = (end - start) / (ordered.length - 1)
  const targets = new Map(ordered.map((node, order) => [node.id, start + step * order]))
  return nodes.map((node) => {
    const target = targets.get(node.id)
    if (target === undefined) return node
    const position: Vec3 = [...node.position]
    position[index] = target
    return { ...node, position: clampNodePosition(position, nodeSize) }
  })
}

export function nudgeNodes(
  nodes: NodeConfig[],
  ids: string[],
  delta: Vec3,
  nodeSize: number,
  lockZ: boolean,
): NodeConfig[] {
  if (ids.length === 0) return nodes
  return nodes.map((node) => {
    if (!ids.includes(node.id)) return node
    const position: Vec3 = [
      node.position[0] + delta[0],
      node.position[1] + delta[1],
      node.position[2] + (lockZ ? 0 : delta[2]),
    ]
    return { ...node, position: clampNodePosition(position, nodeSize) }
  })
}
