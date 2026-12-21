import {
  FLOW_DIRECTIONS,
  NODE_ICONS,
  NODE_SHAPES,
  type CameraView,
  type EdgeConfig,
  type FlowDirection,
  type NodeConfig,
  type NodeIcon,
  type NodeShape,
  type PipelineSnapshot,
  type TrafficMode,
  type Vec3,
} from '../types/pipeline'
import { isGroupLabel, pruneGroupLabels } from './groupLabels'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)
}

export function isCameraView(value: unknown): value is CameraView {
  return (
    isRecord(value) &&
    isFiniteNumber(value.theta) &&
    isFiniteNumber(value.phi) &&
    isFiniteNumber(value.radius)
  )
}

export function isTrafficMode(value: unknown): value is TrafficMode {
  return value === 'normal' || value === 'high'
}

export function isVec3(value: unknown): value is Vec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    isFiniteNumber(value[0]) &&
    isFiniteNumber(value[1]) &&
    isFiniteNumber(value[2])
  )
}

function isNodeShape(value: unknown): value is NodeShape {
  return typeof value === 'string' && (NODE_SHAPES as readonly string[]).includes(value)
}

function isNodeIcon(value: unknown): value is NodeIcon {
  return typeof value === 'string' && (NODE_ICONS as readonly string[]).includes(value)
}

function isFlowDirection(value: unknown): value is FlowDirection {
  return typeof value === 'string' && (FLOW_DIRECTIONS as readonly string[]).includes(value)
}

export function isNodeConfig(value: unknown): value is NodeConfig {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    typeof value.subtitle === 'string' &&
    isHexColor(value.color) &&
    isNodeShape(value.shape) &&
    (value.icon === undefined || isNodeIcon(value.icon)) &&
    (value.nodeType === undefined || typeof value.nodeType === 'string') &&
    isVec3(value.position) &&
    (value.hasPulseRing === undefined || typeof value.hasPulseRing === 'boolean') &&
    (value.hasAlertRing === undefined || typeof value.hasAlertRing === 'boolean')
  )
}

export function isEdgeConfig(value: unknown): value is EdgeConfig {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.source === 'string' &&
    typeof value.target === 'string' &&
    isHexColor(value.color) &&
    (value.responseColor === undefined || isHexColor(value.responseColor)) &&
    isVec3(value.curveOffset) &&
    isFiniteNumber(value.packetSpeed) &&
    typeof value.signalTag === 'string' &&
    isFlowDirection(value.flowDirection)
  )
}

export function isPipelineSnapshot(value: unknown): value is PipelineSnapshot {
  if (!isRecord(value)) return false
  if (!Array.isArray(value.nodes) || !Array.isArray(value.edges)) return false
  if (!value.nodes.every(isNodeConfig) || !value.edges.every(isEdgeConfig)) return false
  if (value.backgroundColor !== undefined && !isHexColor(value.backgroundColor)) return false
  if (value.labelColor !== undefined && !isHexColor(value.labelColor)) return false
  if (value.groupLabels !== undefined && (!Array.isArray(value.groupLabels) || !value.groupLabels.every(isGroupLabel))) {
    return false
  }

  const ids = new Set(value.nodes.map((node) => node.id))
  if (!value.edges.every((edge) => ids.has(edge.source) && ids.has(edge.target))) return false
  if (value.groupLabels?.some((label) => label.nodeIds.some((id) => !ids.has(id)))) return false
  return true
}

export function parsePipelineJson(raw: string): PipelineSnapshot {
  const parsed: unknown = JSON.parse(raw)
  if (isPipelineSnapshot(parsed)) {
    return {
      nodes: parsed.nodes,
      edges: parsed.edges,
      groupLabels: pruneGroupLabels(parsed.groupLabels ?? [], parsed.nodes),
      backgroundColor: parsed.backgroundColor,
      labelColor: parsed.labelColor,
    }
  }

  throw new Error('JSON must contain valid nodes and edges arrays.')
}
