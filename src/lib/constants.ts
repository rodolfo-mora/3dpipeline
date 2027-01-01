export const STORAGE_KEY = 'pipeline-3d-visualizer-ref-2'
export const DEFAULT_BACKGROUND_COLOR = '#070c0e'
export const DEFAULT_FLOOR_COLOR = '#38484e'
export const DEFAULT_LABEL_COLOR = '#EDE6D9'
export const DEFAULT_LABEL_FONT_SIZE = 10
export const MIN_LABEL_FONT_SIZE = 8
export const MAX_LABEL_FONT_SIZE = 20
export const DEFAULT_NODE_SIZE = 1
export const MIN_NODE_SIZE = 0.5
export const MAX_NODE_SIZE = 1.5
export const DEFAULT_LABEL_DISTANCE = 1
export const MIN_LABEL_DISTANCE = 0.4
export const MAX_LABEL_DISTANCE = 2.5
export const DEFAULT_EDITOR_WIDTH = 340
export const MIN_EDITOR_WIDTH = 260
export const MAX_EDITOR_WIDTH = 640
export const DEFAULT_SPIN_SPEED = 1
export const MIN_SPIN_SPEED = 0.25
export const MAX_SPIN_SPEED = 3
export const DEFAULT_CAMERA_THETA = 0.1
export const DEFAULT_CAMERA_PHI = 1.02
export const DEFAULT_CAMERA_RADIUS = 21.2
export const MOBILE_CAMERA_RADIUS = 24.5
export const MIN_CAMERA_PHI = 0.22
export const MAX_CAMERA_PHI = Math.PI / 2 - 0.08
export const MIN_CAMERA_RADIUS = 8
export const MAX_CAMERA_RADIUS = 56
export const FOG_DENSITY = 0.022
export const GRID_Y = -0.7
export const GRID_STEP = 1
export const MIN_NODE_Y = GRID_Y + 0.64
export const LABEL_Y_OFFSET = -1.12
export const GROUP_LABEL_Y_OFFSET = 1.05
export const REGION_SIZE = 32
export const MIN_REGION_GRID = 1
export const MAX_REGION_GRID = 5
export const DEFAULT_REGION_GRID = 3
export const DEFAULT_REGION_COUNT = DEFAULT_REGION_GRID * DEFAULT_REGION_GRID
export const DEFAULT_REGION = 5
export const REGION_COUNTS = [1, 4, 9, 16, 25] as const

export type RegionId = number

let activeRegionCount = DEFAULT_REGION_COUNT

export function clampRegionCount(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_REGION_COUNT
  const count = Math.round(value)
  return (REGION_COUNTS as readonly number[]).includes(count) ? count : DEFAULT_REGION_COUNT
}

export function setRegionLayout(count: number): number {
  activeRegionCount = clampRegionCount(count)
  return activeRegionCount
}

export function getRegionCount(): number {
  return activeRegionCount
}

export function regionGridSize(count = activeRegionCount): number {
  return Math.min(MAX_REGION_GRID, Math.max(MIN_REGION_GRID, Math.round(Math.sqrt(clampRegionCount(count)))))
}

export function worldLimit(count = activeRegionCount): number {
  return (regionGridSize(count) * REGION_SIZE) / 2
}

export function defaultRegion(count = activeRegionCount): number {
  return Math.floor(clampRegionCount(count) / 2) + 1
}

export function regionIds(count = activeRegionCount): number[] {
  return Array.from({ length: clampRegionCount(count) }, (_, index) => index + 1)
}

export function regionDividerOffsets(count = activeRegionCount): number[] {
  const grid = regionGridSize(count)
  const half = (grid - 1) / 2
  const offsets: number[] = []
  for (let index = 0; index < grid - 1; index += 1) {
    offsets.push((index - half + 0.5) * REGION_SIZE)
  }
  return offsets
}

export function isRegionId(value: number, count = activeRegionCount): boolean {
  return Number.isInteger(value) && value >= 1 && value <= clampRegionCount(count)
}

export function clampWorldCoord(value: number): number {
  if (!Number.isFinite(value)) return 0
  const limit = worldLimit()
  return Math.min(limit, Math.max(-limit, value))
}

export function clampRegion(value: number): RegionId {
  if (!Number.isFinite(value)) return defaultRegion()
  const region = Math.round(value)
  return isRegionId(region) ? region : defaultRegion()
}

export function regionCenter(region: number): { x: number; z: number } {
  const grid = regionGridSize()
  const id = clampRegion(region)
  const col = (id - 1) % grid
  const row = Math.floor((id - 1) / grid)
  const offset = (grid - 1) / 2
  return {
    x: (col - offset) * REGION_SIZE,
    z: (row - offset) * REGION_SIZE,
  }
}

export function regionAt(x: number, z: number): RegionId {
  const grid = regionGridSize()
  const offset = (grid - 1) / 2
  const col = Math.min(grid - 1, Math.max(0, Math.round(clampWorldCoord(x) / REGION_SIZE + offset)))
  const row = Math.min(grid - 1, Math.max(0, Math.round(clampWorldCoord(z) / REGION_SIZE + offset)))
  return clampRegion(row * grid + col + 1)
}

export function clampNodeSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_NODE_SIZE
  return Math.min(MAX_NODE_SIZE, Math.max(MIN_NODE_SIZE, Math.round(value * 100) / 100))
}

export function clampLabelDistance(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LABEL_DISTANCE
  return Math.min(MAX_LABEL_DISTANCE, Math.max(MIN_LABEL_DISTANCE, Math.round(value * 100) / 100))
}

export function minNodeY(nodeSize = DEFAULT_NODE_SIZE): number {
  return GRID_Y + 0.64 * clampNodeSize(nodeSize)
}

export function clampNodePosition(
  position: [number, number, number],
  nodeSize = DEFAULT_NODE_SIZE,
): [number, number, number] {
  return [
    clampWorldCoord(position[0]),
    Math.min(8, Math.max(minNodeY(nodeSize), position[1])),
    clampWorldCoord(position[2]),
  ]
}

export function snapNodeToGrid(
  position: [number, number, number],
  enabled: boolean,
): [number, number, number] {
  if (!enabled) return position
  return [
    Math.round(position[0] / GRID_STEP) * GRID_STEP,
    position[1],
    Math.round(position[2] / GRID_STEP) * GRID_STEP,
  ]
}

export function clampLabelPosition(position: [number, number, number]): [number, number, number] {
  return [
    clampWorldCoord(position[0]),
    Math.min(8, Math.max(GRID_Y + 0.2, position[1])),
    clampWorldCoord(position[2]),
  ]
}

export function clampLabelFontSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LABEL_FONT_SIZE
  return Math.min(MAX_LABEL_FONT_SIZE, Math.max(MIN_LABEL_FONT_SIZE, Math.round(value)))
}

export function clampSpinSpeed(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SPIN_SPEED
  return Math.min(MAX_SPIN_SPEED, Math.max(MIN_SPIN_SPEED, value))
}

export function clampEditorWidth(value: number, viewportWidth = MAX_EDITOR_WIDTH + 160): number {
  if (!Number.isFinite(value)) return DEFAULT_EDITOR_WIDTH
  const maxWidth = Math.max(MIN_EDITOR_WIDTH, Math.min(MAX_EDITOR_WIDTH, viewportWidth - 160))
  return Math.min(maxWidth, Math.max(MIN_EDITOR_WIDTH, Math.round(value)))
}

export function defaultCameraView(width = 1200): {
  theta: number
  phi: number
  radius: number
  targetX: number
  targetZ: number
} {
  return {
    theta: DEFAULT_CAMERA_THETA,
    phi: DEFAULT_CAMERA_PHI,
    radius: width < 700 ? MOBILE_CAMERA_RADIUS : DEFAULT_CAMERA_RADIUS,
    targetX: 0,
    targetZ: 0,
  }
}

export function clampCameraView(view: {
  theta: number
  phi: number
  radius: number
  targetX?: number
  targetZ?: number
}): {
  theta: number
  phi: number
  radius: number
  targetX: number
  targetZ: number
} {
  return {
    theta: Number.isFinite(view.theta) ? view.theta : DEFAULT_CAMERA_THETA,
    phi: Number.isFinite(view.phi)
      ? Math.min(MAX_CAMERA_PHI, Math.max(MIN_CAMERA_PHI, view.phi))
      : DEFAULT_CAMERA_PHI,
    radius: Number.isFinite(view.radius)
      ? Math.min(MAX_CAMERA_RADIUS, Math.max(MIN_CAMERA_RADIUS, view.radius))
      : DEFAULT_CAMERA_RADIUS,
    targetX: clampWorldCoord(view.targetX ?? 0),
    targetZ: clampWorldCoord(view.targetZ ?? 0),
  }
}
export const NORMAL_EPS = 14280
export const HIGH_EPS = 42800
export const HIGH_LOAD_MULTIPLIER = 2.6
export const HIGH_LOAD_PACKET_COPIES = 3
export const DEFAULT_LINE_WIDTH = 0.02
export const MIN_LINE_WIDTH = 0.006
export const MAX_LINE_WIDTH = 0.09
export const DEFAULT_PACKET_SIZE = 0.055
export const MIN_PACKET_SIZE = 0.02
export const MAX_PACKET_SIZE = 0.18
export const DEFAULT_PACKET_SPEED = 0.35
export const MIN_PACKET_SPEED = 0.05
export const MAX_PACKET_SPEED = 1.5
export const DEFAULT_LINE_STYLE = 'solid'
export const DEFAULT_PACKET_SHAPE = 'sphere'
export const MAX_IMPORT_BYTES = 1_000_000
export const MAX_PIPELINE_NODES = 256
export const MAX_PIPELINE_EDGES = 512
export const MAX_DETAIL_VIEWS = 32
export const MAX_PIPELINE_GROUP_LABELS = 128
export const MAX_PIPELINE_INCIDENT_STEPS = 40
export const MAX_PIPELINE_ID_LENGTH = 80
export const MAX_PIPELINE_LABEL_LENGTH = 200
export const MAX_PIPELINE_SUBTITLE_LENGTH = 200
export const MAX_PIPELINE_NODE_TYPE_LENGTH = 80
export const MAX_PIPELINE_SIGNAL_TAG_LENGTH = 80

export function clampLineWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LINE_WIDTH
  return Math.min(MAX_LINE_WIDTH, Math.max(MIN_LINE_WIDTH, value))
}

export function clampPacketSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PACKET_SIZE
  return Math.min(MAX_PACKET_SIZE, Math.max(MIN_PACKET_SIZE, value))
}

export function clampPacketSpeed(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PACKET_SPEED
  return Math.min(MAX_PACKET_SPEED, Math.max(MIN_PACKET_SPEED, value))
}
export const RECORD_FPS = 30
export const GIF_FPS = 10
export const DEFAULT_EXPORT_QUALITY = 'regular' as const
export const DEFAULT_RECORD_DURATION = 5 as const

export const SIGNAL_COLORS: Record<string, string> = {
  metrics: '#E9BC67',
  logs: '#69BFE0',
  traces: '#B594DA',
  query: '#51CFAC',
  remediation: '#51CFAC',
  alerts: '#51CFAC',
  telemetry: '#69BFE0',
  events: '#69BFE0',
}

export function signalColor(tag: string): string {
  return SIGNAL_COLORS[tag] ?? '#8aa0a6'
}
