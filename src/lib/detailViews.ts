import type { CameraView, DetailCanvas, EdgeConfig, GroupLabel, NodeConfig } from '../types/pipeline'
import { MAX_DETAIL_VIEWS } from './constants'

export function emptyDetailCanvas(): DetailCanvas {
  return {
    nodes: [],
    edges: [],
    groupLabels: [],
    cameraView: null,
  }
}

export function cloneDetailCanvas(canvas: DetailCanvas): DetailCanvas {
  return {
    nodes: structuredClone(canvas.nodes),
    edges: structuredClone(canvas.edges),
    groupLabels: structuredClone(canvas.groupLabels ?? []),
    cameraView: canvas.cameraView ? { ...canvas.cameraView } : canvas.cameraView ?? null,
  }
}

export function captureDetailCanvas(
  nodes: NodeConfig[],
  edges: EdgeConfig[],
  groupLabels: GroupLabel[],
  cameraView: CameraView | null,
): DetailCanvas {
  return {
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
    groupLabels: structuredClone(groupLabels),
    cameraView: cameraView ? { ...cameraView } : null,
  }
}

export function cloneDetailViews(views: Record<string, DetailCanvas> | undefined): Record<string, DetailCanvas> {
  const next: Record<string, DetailCanvas> = {}
  if (!views) return next
  for (const [id, canvas] of Object.entries(views)) {
    next[id] = cloneDetailCanvas(canvas)
  }
  return next
}

export function stripInnerDetailFlags(nodes: NodeConfig[]): NodeConfig[] {
  return nodes.map((node) => {
    if (node.hasDetailView === undefined) return node
    const { hasDetailView: _ignored, ...rest } = node
    return rest
  })
}

export function pruneDetailViews(
  views: Record<string, DetailCanvas> | undefined,
  parentNodes: NodeConfig[],
): Record<string, DetailCanvas> {
  const parentIds = new Set(parentNodes.map((node) => node.id))
  const next: Record<string, DetailCanvas> = {}
  if (!views) return next
  for (const [id, canvas] of Object.entries(views)) {
    if (!parentIds.has(id)) continue
    if (Object.keys(next).length >= MAX_DETAIL_VIEWS) break
    next[id] = {
      ...cloneDetailCanvas(canvas),
      nodes: stripInnerDetailFlags(canvas.nodes),
    }
  }
  return next
}

export function writeDetailCanvas(
  views: Record<string, DetailCanvas>,
  nodeId: string,
  canvas: DetailCanvas,
): Record<string, DetailCanvas> {
  return {
    ...cloneDetailViews(views),
    [nodeId]: cloneDetailCanvas(canvas),
  }
}

export function dropDetailView(
  views: Record<string, DetailCanvas>,
  nodeId: string,
): Record<string, DetailCanvas> {
  const next = cloneDetailViews(views)
  delete next[nodeId]
  return next
}

export function remapDetailViews(
  views: Record<string, DetailCanvas>,
  idMap: Map<string, string>,
): Record<string, DetailCanvas> {
  const next: Record<string, DetailCanvas> = {}
  for (const [oldId, newId] of idMap) {
    const canvas = views[oldId]
    if (!canvas) continue
    next[newId] = cloneDetailCanvas(canvas)
  }
  return next
}

export function canOpenDetailView(node: NodeConfig | undefined, detailNodeId: string | null): boolean {
  return Boolean(node?.hasDetailView) && detailNodeId === null
}
