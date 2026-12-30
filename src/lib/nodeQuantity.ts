import { OBSERVABILITY_PRESET, STARTER_PRESET } from '../data/presets'
import { clampNodePosition, clampRegion, regionAt, regionCenter } from './constants'
import { createId } from './ids'
import type { EdgeConfig, NodeConfig, NodeIcon, NodeShape, Vec3 } from '../types/pipeline'

export const MIN_NODE_QUANTITY = 1
export const MAX_NODE_QUANTITY = 16

const CATALOG_NODES = [...OBSERVABILITY_PRESET.nodes, ...STARTER_PRESET.nodes]

export const BUILTIN_NODE_TYPES = ['Kafka', 'Proxy'] as const

function builtinAppearance(typeName: string): { shape: NodeShape; icon?: NodeIcon } {
  const key = typeKey(typeName)
  if (key === 'kafka') return { shape: 'stream' }
  if (key === 'proxy') return { shape: 'proxy', icon: 'proxy' }
  return { shape: 'box' }
}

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
    const { kind: _kind, failoverFor: _failoverFor, failoverForIds: _failoverForIds, ...template } = structuredClone(existing)
    return {
      ...template,
      nodeType: typeName,
      label: typeName,
    }
  }

  const catalog = CATALOG_NODES.find((node) => typeKey(node.label) === typeKey(typeName))
  if (catalog) {
    const { kind: _kind, failoverFor: _failoverFor, failoverForIds: _failoverForIds, ...template } = structuredClone(catalog)
    const appearance = builtinAppearance(catalog.label)
    return {
      ...template,
      id: createId('node'),
      nodeType: catalog.label,
      label: catalog.label,
      shape: appearance.shape === 'box' ? template.shape : appearance.shape,
      ...(appearance.icon && !template.icon ? { icon: appearance.icon } : {}),
    }
  }

  const appearance = builtinAppearance(typeName)
  return {
    id: createId('node'),
    nodeType: typeName,
    label: typeName,
    subtitle: typeKey(typeName) === 'proxy' ? 'Traffic relay' : 'Custom service',
    color: '#69BFE0',
    shape: appearance.shape,
    ...(appearance.icon ? { icon: appearance.icon } : {}),
    position: [0, 0.2, 0],
  }
}

function createPosition(
  origin: { x: number; z: number },
  templateY: number,
  existing: NodeConfig[],
  index: number,
): Vec3 {
  const anchor = existing[0]?.position ?? clampNodePosition([origin.x, templateY, origin.z])
  if (existing.length === 0 && index === 0) return anchor
  return replicaPosition(anchor, existing.length + index)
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

  const nextNodes = nodes.map((node) =>
    typed.some((member) => member.id === node.id) ? { ...node, nodeType: typeName } : node,
  )
  const created: NodeConfig[] = []
  for (let index = 0; index < nextQuantity; index += 1) {
    created.push({
      ...structuredClone(template),
      id: createId('node'),
      nodeType: typeName,
      label: typeName,
      position: createPosition(origin, template.position[1], current, index),
    })
  }

  const withCreated = [...nextNodes, ...created]
  const allMembers = nodesOfType(withCreated, typeName)
  const memberIds = new Set(allMembers.map((node) => node.id))
  const labeled = withCreated.map((node) => {
    if (!memberIds.has(node.id)) return node
    const index = allMembers.findIndex((member) => member.id === node.id)
    return {
      ...node,
      nodeType: typeName,
      label: replicaLabel(typeName, index, allMembers.length),
    }
  })

  return { nodes: labeled, edges, typeName, quantity: nextQuantity }
}
