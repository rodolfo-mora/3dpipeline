import { edgeDisplayName } from './edgeGeometry'
import type { EdgeConfig, NodeConfig } from '../types/pipeline'

export interface SearchHit {
  kind: 'node' | 'edge'
  id: string
  label: string
}

export function searchTopology(query: string, nodes: NodeConfig[], edges: EdgeConfig[]): SearchHit[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const hits: SearchHit[] = []
  for (const node of nodes) {
    const haystack = `${node.label} ${node.subtitle} ${node.nodeType ?? ''} ${node.id}`.toLowerCase()
    if (haystack.includes(needle)) hits.push({ kind: 'node', id: node.id, label: node.label })
  }
  for (const edge of edges) {
    const label = edgeDisplayName(edge, nodes)
    const haystack = `${label} ${edge.signalTag} ${edge.id}`.toLowerCase()
    if (haystack.includes(needle)) hits.push({ kind: 'edge', id: edge.id, label })
  }
  return hits.slice(0, 12)
}
