import {
  DEFAULT_LABEL_COLOR,
  DEFAULT_LABEL_FONT_SIZE,
  GROUP_LABEL_Y_OFFSET,
  clampLabelFontSize,
  clampLabelPosition,
} from './constants'
import type { GroupLabel, NodeConfig, Vec3 } from '../types/pipeline'

export interface GroupLabelStyle {
  color: string
  fontSize: number
}

function isVec3(value: unknown): value is Vec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((entry) => typeof entry === 'number' && Number.isFinite(entry))
  )
}

export function isGroupLabel(value: unknown): value is GroupLabel {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'text' in value &&
    'nodeIds' in value &&
    typeof value.id === 'string' &&
    typeof value.text === 'string' &&
    Array.isArray(value.nodeIds) &&
    value.nodeIds.every((id) => typeof id === 'string') &&
    (!('position' in value) || value.position === undefined || isVec3(value.position)) &&
    (!('color' in value) ||
      value.color === undefined ||
      (typeof value.color === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.color))) &&
    (!('fontSize' in value) ||
      value.fontSize === undefined ||
      (typeof value.fontSize === 'number' && Number.isFinite(value.fontSize)))
  )
}

export function defaultGroupLabelPosition(index: number): Vec3 {
  return [((index % 5) - 2) * 1.4, 1.6, Math.floor(index / 5) * 1.2]
}

export function nextGroupLabelName(labels: GroupLabel[]): string {
  const used = new Set(labels.map((label) => label.text))
  if (!used.has('Label')) return 'Label'
  let index = 2
  while (used.has(`Label ${index}`)) index += 1
  return `Label ${index}`
}

export function groupLabelPosition(label: GroupLabel, nodes: NodeConfig[]): Vec3 | null {
  if (isVec3(label.position)) return label.position
  const members = nodes.filter((node) => label.nodeIds.includes(node.id))
  if (members.length === 0) return null
  const total = members.reduce(
    (sum, node) => [sum[0] + node.position[0], Math.max(sum[1], node.position[1]), sum[2] + node.position[2]] as Vec3,
    [0, Number.NEGATIVE_INFINITY, 0] as Vec3,
  )
  return [total[0] / members.length, total[1] + GROUP_LABEL_Y_OFFSET, total[2] / members.length]
}

export function normalizeGroupLabel(
  label: GroupLabel,
  nodes: NodeConfig[],
  index = 0,
  style?: GroupLabelStyle,
): GroupLabel {
  const fallback = groupLabelPosition(label, nodes) ?? defaultGroupLabelPosition(index)
  const color =
    typeof label.color === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(label.color)
      ? label.color
      : (style?.color ?? DEFAULT_LABEL_COLOR)
  const fontSize = clampLabelFontSize(label.fontSize ?? style?.fontSize ?? DEFAULT_LABEL_FONT_SIZE)
  return {
    ...label,
    position: clampLabelPosition(isVec3(label.position) ? label.position : fallback),
    color,
    fontSize,
  }
}

export function pruneGroupLabels(
  labels: GroupLabel[],
  nodes: NodeConfig[],
  style?: GroupLabelStyle,
): GroupLabel[] {
  const ids = new Set(nodes.map((node) => node.id))
  return labels.map((label, index) =>
    normalizeGroupLabel(
      {
        ...label,
        nodeIds: label.nodeIds.filter((id) => ids.has(id)),
      },
      nodes,
      index,
      style,
    ),
  )
}

export function syncGroupLabelsForNodes(
  labels: GroupLabel[],
  previousNodes: NodeConfig[],
  nextNodes: NodeConfig[],
): GroupLabel[] {
  const previousIds = new Set(previousNodes.map((node) => node.id))
  const added = nextNodes.filter((node) => !previousIds.has(node.id))
  const pruned = pruneGroupLabels(labels, nextNodes)
  if (added.length === 0) return pruned

  return pruned.map((label) => {
    const nodeIds = [...label.nodeIds]
    for (const node of added) {
      const typeName = node.nodeType ?? node.label.replace(/\s+\d+$/, '')
      const taggedSameType = previousNodes.some((previous) => {
        if (!label.nodeIds.includes(previous.id)) return false
        const previousType = previous.nodeType ?? previous.label.replace(/\s+\d+$/, '')
        return previousType === typeName
      })
      if (taggedSameType && !nodeIds.includes(node.id)) nodeIds.push(node.id)
    }
    return { ...label, nodeIds }
  })
}
