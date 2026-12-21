export const STORAGE_KEY = 'pipeline-3d-visualizer-ref-2'
export const DEFAULT_BACKGROUND_COLOR = '#070c0e'
export const DEFAULT_SPIN_SPEED = 1
export const MIN_SPIN_SPEED = 0.25
export const MAX_SPIN_SPEED = 3
export const FOG_DENSITY = 0.022
export const GRID_Y = -0.7
export const MIN_NODE_Y = GRID_Y + 0.64
export const LABEL_Y_OFFSET = -1.12

export function clampNodePosition(position: [number, number, number]): [number, number, number] {
  return [
    Math.min(16, Math.max(-16, position[0])),
    Math.min(8, Math.max(MIN_NODE_Y, position[1])),
    Math.min(16, Math.max(-16, position[2])),
  ]
}

export function clampSpinSpeed(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SPIN_SPEED
  return Math.min(MAX_SPIN_SPEED, Math.max(MIN_SPIN_SPEED, value))
}
export const NORMAL_EPS = 14280
export const HIGH_EPS = 42800
export const HIGH_LOAD_MULTIPLIER = 2.6
export const RECORD_DURATION_MS = 5000
export const RECORD_FILENAME = 'pipeline-3d.webm'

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
