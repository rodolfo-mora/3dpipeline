import type { GroupLabel, NodeConfig, Vec3 } from '../types/pipeline'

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
    value.nodeIds.every((id) => typeof id === 'string')
  )
}

export function pruneGroupLabels(labels: GroupLabel[], nodes: NodeConfig[]): GroupLabel[] {
  const ids = new Set(nodes.map((node) => node.id))
  return labels.map((label) => ({
    ...label,
    nodeIds: label.nodeIds.filter((id) => ids.has(id)),
  }))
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

export function groupLabelPosition(label: GroupLabel, nodes: NodeConfig[]): Vec3 | null {
  const members = nodes.filter((node) => label.nodeIds.includes(node.id))
  if (members.length === 0) return null
  const total = members.reduce(
    (sum, node) => [sum[0] + node.position[0], Math.max(sum[1], node.position[1]), sum[2] + node.position[2]] as Vec3,
    [0, Number.NEGATIVE_INFINITY, 0] as Vec3,
  )
  return [total[0] / members.length, total[1], total[2] / members.length]
}
