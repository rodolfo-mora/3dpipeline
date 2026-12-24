import { GRID_STEP, WORLD_LIMIT, clampWorldCoord, regionAt } from './constants'

export const SPACING_ALIGN_BAND = 0.7
export const SPACING_SNAP = 0.42
export const SPACING_MATCH = 0.04
export const SPACING_MIN_GAP = 0.75
const GAP_OFFSET = 0.78
const GAP_TICK = 0.28

export interface SpacingNode {
  id: string
  x: number
  z: number
}

export interface SpacingSegment {
  x1: number
  z1: number
  x2: number
  z2: number
  kind: 'align' | 'gap'
}

export interface SpacingResolution {
  x: number
  z: number
  segments: SpacingSegment[]
}

interface Gap {
  axis: 'x' | 'z'
  distance: number
  a: SpacingNode
  b: SpacingNode
}

function nearly(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance
}

function axisValue(node: SpacingNode, axis: 'x' | 'z'): number {
  return axis === 'x' ? node.x : node.z
}

function crossValue(node: SpacingNode, axis: 'x' | 'z'): number {
  return axis === 'x' ? node.z : node.x
}

function aligned(a: SpacingNode, b: SpacingNode, axis: 'x' | 'z', band: number): boolean {
  return nearly(crossValue(a, axis), crossValue(b, axis), band)
}

function regionNodes(nodes: SpacingNode[], movingIds: Set<string>, region: number): SpacingNode[] {
  return nodes.filter((node) => !movingIds.has(node.id) && regionAt(node.x, node.z) === region)
}

function collectGaps(nodes: SpacingNode[], axis: 'x' | 'z', band: number): Gap[] {
  const gaps: Gap[] = []
  for (let i = 0; i < nodes.length; i += 1) {
    const a = nodes[i]
    if (!a) continue
    for (let j = i + 1; j < nodes.length; j += 1) {
      const b = nodes[j]
      if (!b || !aligned(a, b, axis, band)) continue
      const distance = Math.abs(axisValue(a, axis) - axisValue(b, axis))
      if (distance < SPACING_MIN_GAP) continue
      gaps.push({ axis, distance, a, b })
    }
  }
  return gaps
}

function closestSnap(value: number, candidates: number[]): number | null {
  let best: number | null = null
  let bestDelta = SPACING_SNAP
  for (const candidate of candidates) {
    const delta = Math.abs(candidate - value)
    if (delta <= bestDelta) {
      best = candidate
      bestDelta = delta
    }
  }
  return best
}

function alignmentCandidates(value: number, others: SpacingNode[], axis: 'x' | 'z'): number[] {
  return others.map((node) => axisValue(node, axis)).filter((candidate) => nearly(candidate, value, SPACING_SNAP))
}

function spacingCandidates(
  dragged: SpacingNode,
  others: SpacingNode[],
  axis: 'x' | 'z',
): number[] {
  const peers = others.filter((node) => aligned(dragged, node, axis, SPACING_ALIGN_BAND))
  const candidates: number[] = []
  const value = axisValue(dragged, axis)

  for (let i = 0; i < peers.length; i += 1) {
    const left = peers[i]
    if (!left) continue
    for (let j = i + 1; j < peers.length; j += 1) {
      const right = peers[j]
      if (!right) continue
      const low = Math.min(axisValue(left, axis), axisValue(right, axis))
      const high = Math.max(axisValue(left, axis), axisValue(right, axis))
      if (high - low < SPACING_MIN_GAP * 2) continue
      const mid = (low + high) / 2
      if (value > low - SPACING_SNAP && value < high + SPACING_SNAP) candidates.push(mid)
    }
  }

  const referenceGaps = collectGaps(others, axis, SPACING_ALIGN_BAND)
  for (const peer of peers) {
    const peerValue = axisValue(peer, axis)
    for (const gap of referenceGaps) {
      candidates.push(peerValue + gap.distance, peerValue - gap.distance)
    }
    for (const other of peers) {
      if (other.id === peer.id) continue
      const gap = Math.abs(axisValue(other, axis) - peerValue)
      if (gap < SPACING_MIN_GAP) continue
      const outward = peerValue + Math.sign(peerValue - axisValue(other, axis)) * gap
      candidates.push(outward)
    }
  }

  return candidates.filter((candidate) => Math.abs(candidate) <= WORLD_LIMIT + SPACING_SNAP)
}

function snapAxis(
  value: number,
  dragged: SpacingNode,
  others: SpacingNode[],
  axis: 'x' | 'z',
  snapGrid: boolean,
): number {
  const alignedValue = closestSnap(value, alignmentCandidates(value, others, axis))
  const base = alignedValue ?? value
  const probe = axis === 'x' ? { ...dragged, x: base } : { ...dragged, z: base }
  const spaced = closestSnap(base, spacingCandidates(probe, others, axis))
  if (spaced !== null) return spaced
  if (alignedValue !== null) return alignedValue
  if (!snapGrid) return value
  return Math.round(value / GRID_STEP) * GRID_STEP
}

function gapSegment(gap: Gap): SpacingSegment {
  if (gap.axis === 'x') {
    const z = (gap.a.z + gap.b.z) / 2 + GAP_OFFSET
    return { x1: gap.a.x, z1: z, x2: gap.b.x, z2: z, kind: 'gap' }
  }
  const x = (gap.a.x + gap.b.x) / 2 + GAP_OFFSET
  return { x1: x, z1: gap.a.z, x2: x, z2: gap.b.z, kind: 'gap' }
}

function alignSegment(nodes: SpacingNode[], axis: 'x' | 'z', value: number): SpacingSegment | null {
  const alignedNodes = nodes.filter((node) => nearly(axisValue(node, axis), value, SPACING_MATCH))
  if (alignedNodes.length < 2) return null
  const crosses = alignedNodes.map((node) => crossValue(node, axis))
  const min = Math.min(...crosses) - 0.6
  const max = Math.max(...crosses) + 0.6
  if (axis === 'x') return { x1: value, z1: min, x2: value, z2: max, kind: 'align' }
  return { x1: min, z1: value, x2: max, z2: value, kind: 'align' }
}

export function spacingGuideSegments(dragged: SpacingNode, others: SpacingNode[]): SpacingSegment[] {
  const segments: SpacingSegment[] = []
  const group = [dragged, ...others]

  const xAlign = alignSegment(group, 'x', dragged.x)
  const zAlign = alignSegment(group, 'z', dragged.z)
  if (xAlign) segments.push(xAlign)
  if (zAlign) segments.push(zAlign)

  for (const axis of ['x', 'z'] as const) {
    const peers = others.filter((node) => aligned(dragged, node, axis, SPACING_ALIGN_BAND))
    const involved = [dragged, ...peers]
    const gaps = collectGaps(involved, axis, SPACING_ALIGN_BAND)
    const draggedGaps = gaps.filter((gap) => gap.a.id === dragged.id || gap.b.id === dragged.id)
    if (draggedGaps.length === 0) continue
    const matched = gaps.filter((gap) =>
      draggedGaps.some((draggedGap) => nearly(gap.distance, draggedGap.distance, SPACING_MATCH)),
    )
    const equal = matched.filter((gap) =>
      matched.some(
        (other) =>
          other !== gap &&
          nearly(other.distance, gap.distance, SPACING_MATCH) &&
          (other.a.id === dragged.id ||
            other.b.id === dragged.id ||
            gap.a.id === dragged.id ||
            gap.b.id === dragged.id),
      ),
    )
    const unique = new Map<string, Gap>()
    for (const gap of equal) {
      const key = [gap.a.id, gap.b.id].sort().join(':')
      unique.set(key, gap)
    }
    for (const gap of unique.values()) segments.push(gapSegment(gap))
  }

  return segments
}

export function spacingMarkTicks(segment: SpacingSegment): SpacingSegment[] {
  if (segment.kind !== 'gap') return []
  const horizontal = nearly(segment.z1, segment.z2, 0.001)
  if (horizontal) {
    return [
      { x1: segment.x1, z1: segment.z1 - GAP_TICK, x2: segment.x1, z2: segment.z1 + GAP_TICK, kind: 'gap' },
      { x1: segment.x2, z1: segment.z2 - GAP_TICK, x2: segment.x2, z2: segment.z2 + GAP_TICK, kind: 'gap' },
    ]
  }
  return [
    { x1: segment.x1 - GAP_TICK, z1: segment.z1, x2: segment.x1 + GAP_TICK, z2: segment.z1, kind: 'gap' },
    { x1: segment.x2 - GAP_TICK, z1: segment.z2, x2: segment.x2 + GAP_TICK, z2: segment.z2, kind: 'gap' },
  ]
}

export function resolveNodeSpacing(options: {
  anchorId: string
  x: number
  z: number
  nodes: SpacingNode[]
  movingIds: string[]
  region: number
  snapGrid: boolean
}): SpacingResolution {
  const moving = new Set(options.movingIds)
  const others = regionNodes(options.nodes, moving, options.region)
  const dragged = { id: options.anchorId, x: options.x, z: options.z }
  const x = clampWorldCoord(snapAxis(options.x, dragged, others, 'x', options.snapGrid))
  const z = clampWorldCoord(snapAxis(options.z, { ...dragged, x }, others, 'z', options.snapGrid))
  return {
    x,
    z,
    segments: spacingGuideSegments({ id: options.anchorId, x, z }, others),
  }
}
