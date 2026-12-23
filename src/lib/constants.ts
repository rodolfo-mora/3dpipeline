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
    Math.min(16, Math.max(-16, position[0])),
    Math.min(8, Math.max(minNodeY(nodeSize), position[1])),
    Math.min(16, Math.max(-16, position[2])),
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
    Math.min(16, Math.max(-16, position[0])),
    Math.min(8, Math.max(GRID_Y + 0.2, position[1])),
    Math.min(16, Math.max(-16, position[2])),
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

export function defaultCameraView(width = 1200): { theta: number; phi: number; radius: number } {
  return {
    theta: DEFAULT_CAMERA_THETA,
    phi: DEFAULT_CAMERA_PHI,
    radius: width < 700 ? MOBILE_CAMERA_RADIUS : DEFAULT_CAMERA_RADIUS,
  }
}

export function clampCameraView(view: { theta: number; phi: number; radius: number }): {
  theta: number
  phi: number
  radius: number
} {
  return {
    theta: Number.isFinite(view.theta) ? view.theta : DEFAULT_CAMERA_THETA,
    phi: Number.isFinite(view.phi)
      ? Math.min(MAX_CAMERA_PHI, Math.max(MIN_CAMERA_PHI, view.phi))
      : DEFAULT_CAMERA_PHI,
    radius: Number.isFinite(view.radius)
      ? Math.min(MAX_CAMERA_RADIUS, Math.max(MIN_CAMERA_RADIUS, view.radius))
      : DEFAULT_CAMERA_RADIUS,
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
export const DEFAULT_LINE_STYLE = 'solid'
export const DEFAULT_PACKET_SHAPE = 'sphere'

export function clampLineWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LINE_WIDTH
  return Math.min(MAX_LINE_WIDTH, Math.max(MIN_LINE_WIDTH, value))
}

export function clampPacketSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PACKET_SIZE
  return Math.min(MAX_PACKET_SIZE, Math.max(MIN_PACKET_SIZE, value))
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
