export const NODE_SHAPES = [
  'box',
  'cylinder',
  'octahedron',
  'icosahedron',
  'sphere',
  'torus',
  'cone',
  'layers',
  'sunburst',
  'beacon',
  'helm',
  'penguin',
  'flame',
  'db',
  'cloud',
  'agent',
  'stream',
  'proxy',
] as const

export type NodeShape = (typeof NODE_SHAPES)[number]

export const NODE_ICONS = [
  'server',
  'box',
  'activity',
  'database',
  'file-text',
  'git-branch',
  'layout-dashboard',
  'bot',
  'bell',
  'cpu',
  'cloud',
  'network',
  'shield',
  'zap',
  'hexagon',
  'circle',
  'layers',
  'radio',
  'workflow',
  'terminal',
  'hard-drive',
  'gauge',
  'proxy',
] as const

export type NodeIcon = (typeof NODE_ICONS)[number]

export const FLOW_DIRECTIONS = ['forward', 'backward', 'bidirectional'] as const

export type FlowDirection = (typeof FLOW_DIRECTIONS)[number]

export const EDGE_KINDS = ['flow', 'failover'] as const

export type EdgeKind = (typeof EDGE_KINDS)[number]

export const NODE_KINDS = ['primary', 'failover'] as const

export type NodeKind = (typeof NODE_KINDS)[number]

export const LINE_STYLES = ['solid', 'dotted'] as const

export type LineStyle = (typeof LINE_STYLES)[number]

export const PACKET_SHAPES = ['sphere', 'box', 'octahedron', 'icosahedron', 'cone', 'cylinder', 'arrow'] as const

export type PacketShape = (typeof PACKET_SHAPES)[number]

export const SIGNAL_CATEGORIES = [
  'metrics',
  'logs',
  'traces',
  'alerts',
  'query',
  'remediation',
  'telemetry',
  'events',
] as const

export type SignalCategory = (typeof SIGNAL_CATEGORIES)[number] | (string & {})

export type Vec3 = [number, number, number]

export interface NodeConfig {
  id: string
  label: string
  subtitle: string
  color: string
  shape: NodeShape
  icon?: NodeIcon
  nodeType?: string
  position: Vec3
  hasPulseRing?: boolean
  hasAlertRing?: boolean
  kind?: NodeKind
  failoverFor?: string
  failoverForIds?: string[]
  hasDetailView?: boolean
}

export interface EdgeConfig {
  id: string
  source: string
  target: string
  sourcePoint?: Vec3
  targetPoint?: Vec3
  color: string
  responseColor?: string
  curveOffset: Vec3
  packetSpeed: number
  signalTag: string
  flowDirection: FlowDirection
  lineWidth?: number
  lineStyle?: LineStyle
  packetSize?: number
  packetShape?: PacketShape
  kind?: EdgeKind
  failoverFor?: string
  failoverForIds?: string[]
}

export interface GroupLabel {
  id: string
  text: string
  nodeIds: string[]
  position: Vec3
  color?: string
  fontSize?: number
}

export interface IncidentStep {
  id: string
  label: string
  holdSeconds: number
  trafficMode: TrafficMode
  alertActive: boolean
  alertSourceId: string | null
  alertTargetId: string | null
  interruptedEdgeIds: string[]
  failedNodeIds: string[]
}

export interface DetailCanvas {
  nodes: NodeConfig[]
  edges: EdgeConfig[]
  groupLabels?: GroupLabel[]
  cameraView?: CameraView | null
}

export interface PipelineSnapshot {
  nodes: NodeConfig[]
  edges: EdgeConfig[]
  groupLabels?: GroupLabel[]
  detailViews?: Record<string, DetailCanvas>
  backgroundColor?: string
  floorColor?: string
  labelColor?: string
  labelFontSize?: number
  labelDistance?: number
  nodeSize?: number
  themeWindow?: string
  themePanel?: string
  themeAccent?: string
  spinSpeed?: number
  nodeSpinSpeed?: number
  cameraView?: CameraView | null
  activeRegion?: number
  regionCount?: number
  animationStops?: number[]
  animationLoop?: boolean
  animationSpin?: boolean
  animationDuration?: number
  trafficMode?: TrafficMode
  viewMode?: ViewMode
  alertActive?: boolean
  alertSourceId?: string | null
  alertTargetId?: string | null
  autoRotate?: boolean
  nodeSpin?: boolean
  snapToGrid?: boolean
  spacingGuides?: boolean
  lockZAxis?: boolean
  selectedSignal?: string | null
  interruptedEdgeIds?: string[]
  interruptEdgeId?: string | null
  failedNodeIds?: string[]
  failNodeId?: string | null
  randomFailures?: boolean
  randomInterrupts?: boolean
  randomNodeFailures?: boolean
  failureIntervalMin?: number
  failureIntervalMax?: number
  incidentSteps?: IncidentStep[]
}

export interface PipelinePreset {
  id: string
  name: string
  description: string
  nodes: NodeConfig[]
  edges: EdgeConfig[]
}

export type TrafficMode = 'normal' | 'high'

export type ViewMode = '3d' | '2d'

export const EXPORT_QUALITIES = ['regular', 'high', 'highest'] as const

export type ExportQuality = (typeof EXPORT_QUALITIES)[number]

export const EXPORT_FORMATS = ['webm', 'gif'] as const

export type ExportFormat = (typeof EXPORT_FORMATS)[number]

export const RECORD_DURATIONS = [5, 10, 15] as const

export type RecordDuration = (typeof RECORD_DURATIONS)[number]

export interface CameraView {
  theta: number
  phi: number
  radius: number
  targetX?: number
  targetZ?: number
}

export const COLOR_PALETTE = [
  '#E9BC67',
  '#69BFE0',
  '#B594DA',
  '#51CFAC',
  '#F27570',
  '#EDE6D9',
  '#8aa0a6',
  '#0F172A',
] as const

export const COLOR_SWATCHES = [
  '#F27570',
  '#F97316',
  '#E9BC67',
  '#EAB308',
  '#84CC16',
  '#22C55E',
  '#51CFAC',
  '#14B8A6',
  '#69BFE0',
  '#38BDF8',
  '#3B82F6',
  '#6366F1',
  '#B594DA',
  '#A78BFA',
  '#D946EF',
  '#EC4899',
  '#EDE6D9',
  '#D6D3D1',
  '#8AA0A6',
  '#64748B',
  '#334155',
  '#1E293B',
  '#0F172A',
  '#FFFFFF',
] as const

export const DEFAULT_RESPONSE_COLOR = '#51CFAC'
