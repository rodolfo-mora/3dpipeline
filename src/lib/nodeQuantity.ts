import { OBSERVABILITY_PRESET, STARTER_PRESET } from '../data/presets'
import { clampNodePosition, clampRegion, regionAt, regionCenter } from './constants'
import { createId } from './ids'
import type { EdgeConfig, NodeConfig, Vec3 } from '../types/pipeline'

export const MIN_NODE_QUANTITY = 1
export const MAX_NODE_QUANTITY = 16

const CATALOG_NODES = [...OBSERVABILITY_PRESET.nodes, ...STARTER_PRESET.nodes]

export function clampNodeQuantity(value: number): number {
  if (!Number.isFinite(value)) return MIN_NODE_QUANTITY
  return Math.min(MAX_NODE_QUANTITY, Math.max(MIN_NODE_QUANTITY, Math.round(value)))
}

export function typeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
    .replace(/\d+$/, '')
}

export function nodeTypeName(node: NodeConfig): string {
  return node.nodeType?.trim() || node.label.replace(/\s+\d+$/, '').trim() || node.label
}

export function nodesOfType(nodes: NodeConfig[], typeName: string): NodeConfig[] {
  const key = typeKey(typeName)
  return nodes.filter((node) => typeKey(nodeTypeName(node)) === key)
}

export function nodesOfTypeInRegion(nodes: NodeConfig[], typeName: string, region: number): NodeConfig[] {
  const id = clampRegion(region)
  return nodesOfType(nodes, typeName).filter((node) => regionAt(node.position[0], node.position[2]) === id)
}

export function resolveTypeName(nodes: NodeConfig[], requested: string): string {
  const key = typeKey(requested)
  const existing = nodes.find((node) => typeKey(nodeTypeName(node)) === key)
  if (existing) return nodeTypeName(existing)
  const catalog = CATALOG_NODES.find((node) => typeKey(node.label) === key)
  if (catalog) return catalog.label
  return requested.trim()
}

function replicaLabel(typeName: string, index: number, total: number): string {
  return total === 1 ? typeName : `${typeName} ${index + 1}`
}

function replicaPosition(base: Vec3, index: number): Vec3 {
  if (index === 0) return base
  return clampNodePosition([base[0], base[1], base[2] - index * 2.2])
}

function templateForType(nodes: NodeConfig[], typeName: string): NodeConfig {
  const existing = nodesOfType(nodes, typeName)[0]
  if (existing) {
    return {
      ...structuredClone(existing),
      nodeType: typeName,
      label: typeName,
    }
  }

  const catalog = CATALOG_NODES.find((node) => typeKey(node.label) === typeKey(typeName))
  if (catalog) {
    return {
      ...structuredClone(catalog),
      id: createId('node'),
      nodeType: catalog.label,
      label: catalog.label,
    }
  }

  return {
    id: createId('node'),
    nodeType: typeName,
    label: typeName,
    subtitle: 'Custom service',
    color: '#69BFE0',
    shape: 'box',
    position: [0, 0.2, 0],
  }
}

function edgeExists(edges: EdgeConfig[], source: string, target: string): boolean {
  return edges.some(
    (edge) =>
      (edge.source === source && edge.target === target) || (edge.source === target && edge.target === source),
  )
}

export function applyNodeTypeQuantity(
  nodes: NodeConfig[],
  edges: EdgeConfig[],
  requestedType: string,
  quantity: number,
  region = 5,
): { nodes: NodeConfig[]; edges: EdgeConfig[]; typeName: string; quantity: number } | { error: string } {
  const typeName = resolveTypeName(nodes, requestedType)
  if (!typeName) return { error: 'Enter a node type.' }

  const activeRegion = clampRegion(region)
  const origin = regionCenter(activeRegion)
  const nextQuantity = clampNodeQuantity(quantity)
  const typed = nodesOfType(nodes, typeName)
  const current = nodesOfTypeInRegion(nodes, typeName, activeRegion)
  const template = templateForType(nodes, typeName)
  const templateEdges = current[0]
    ? edges.filter((edge) => edge.source === current[0].id || edge.target === current[0].id)
    : []

  let nextNodes = nodes.map((node) =>
    typed.some((member) => member.id === node.id) ? { ...node, nodeType: typeName } : node,
  )
  let nextEdges = [...edges]

  if (current.length === 0) {
    const created: NodeConfig = {
      ...template,
      id: createId('node'),
      nodeType: typeName,
      label: typeName,
      position: clampNodePosition([origin.x, template.position[1], origin.z]),
    }
    nextNodes = [...nextNodes, created]
  }

  let members = nodesOfTypeInRegion(nextNodes, typeName, activeRegion)

  if (members.length < nextQuantity) {
    const anchor = members[0]
    const created: NodeConfig[] = []
    for (let index = members.length; index < nextQuantity; index += 1) {
      created.push({
        ...structuredClone(anchor),
        id: createId('node'),
        nodeType: typeName,
        label: replicaLabel(typeName, index, nextQuantity),
        position: replicaPosition(anchor.position, index),
      })
    }
    nextNodes = [...nextNodes, ...created]
    for (const replica of created) {
      const clonedIds = new Map<string, string>()
      const clonedEdges: EdgeConfig[] = []
      for (const edge of templateEdges) {
        const source = edge.source === anchor.id ? replica.id : edge.source
        const target = edge.target === anchor.id ? replica.id : edge.target
        if (source === target || edgeExists(nextEdges, source, target)) continue
        const id = createId('edge')
        clonedIds.set(edge.id, id)
        clonedEdges.push({
          ...structuredClone(edge),
          id,
          source,
          target,
        })
      }
      for (const edge of clonedEdges) {
        nextEdges.push({
          ...edge,
          failoverFor: edge.failoverFor ? (clonedIds.get(edge.failoverFor) ?? edge.failoverFor) : edge.failoverFor,
        })
      }
    }
    members = nodesOfTypeInRegion(nextNodes, typeName, activeRegion)
  }

  if (members.length > nextQuantity) {
    const removed = new Set(members.slice(nextQuantity).map((node) => node.id))
    nextNodes = nextNodes.filter((node) => !removed.has(node.id))
    nextEdges = nextEdges.filter((edge) => !removed.has(edge.source) && !removed.has(edge.target))
  }

  const allMembers = nodesOfType(nextNodes, typeName)
  const memberIds = new Set(allMembers.map((node) => node.id))
  nextNodes = nextNodes.map((node) => {
    if (!memberIds.has(node.id)) return node
    const index = allMembers.findIndex((member) => member.id === node.id)
    return {
      ...node,
      nodeType: typeName,
      label: replicaLabel(typeName, index, allMembers.length),
    }
  })

  return { nodes: nextNodes, edges: nextEdges, typeName, quantity: nextQuantity }
}
