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
  type ExportQuality,
  type IncidentStep,
  type RecordDuration,
  type ViewMode,
  type Vec3,
} from '../types/pipeline'
import { isGroupLabel, pruneGroupLabels } from './groupLabels'
import { isEdgeKind } from './failover'
import { isNodeKind } from './nodeFailover'
import { isLineStyle, isPacketShape, normalizeEdges, normalizeNodes } from './links'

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

export function isViewMode(value: unknown): value is ViewMode {
  return value === '3d' || value === '2d'
}

export function isExportQuality(value: unknown): value is ExportQuality {
  return value === 'regular' || value === 'high' || value === 'highest'
}

export function isRecordDuration(value: unknown): value is RecordDuration {
  return value === 5 || value === 10 || value === 15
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
    (value.hasAlertRing === undefined || typeof value.hasAlertRing === 'boolean') &&
    (value.kind === undefined || isNodeKind(value.kind)) &&
    (value.failoverFor === undefined || typeof value.failoverFor === 'string') &&
    (value.failoverForIds === undefined ||
      (Array.isArray(value.failoverForIds) && value.failoverForIds.every((id) => typeof id === 'string')))
  )
}

export function isEdgeConfig(value: unknown): value is EdgeConfig {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.source === 'string' &&
    typeof value.target === 'string' &&
    (value.source ? value.sourcePoint === undefined || isVec3(value.sourcePoint) : isVec3(value.sourcePoint)) &&
    (value.target ? value.targetPoint === undefined || isVec3(value.targetPoint) : isVec3(value.targetPoint)) &&
    isHexColor(value.color) &&
    (value.responseColor === undefined || isHexColor(value.responseColor)) &&
    isVec3(value.curveOffset) &&
    isFiniteNumber(value.packetSpeed) &&
    typeof value.signalTag === 'string' &&
    isFlowDirection(value.flowDirection) &&
    (value.lineWidth === undefined || isFiniteNumber(value.lineWidth)) &&
    (value.lineStyle === undefined || isLineStyle(value.lineStyle)) &&
    (value.packetSize === undefined || isFiniteNumber(value.packetSize)) &&
    (value.packetShape === undefined || isPacketShape(value.packetShape)) &&
    (value.kind === undefined || isEdgeKind(value.kind)) &&
    (value.failoverFor === undefined || typeof value.failoverFor === 'string') &&
    (value.failoverForIds === undefined ||
      (Array.isArray(value.failoverForIds) && value.failoverForIds.every((id) => typeof id === 'string')))
  )
}

function isIncidentStep(value: unknown): value is IncidentStep {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    isFiniteNumber(value.holdSeconds) &&
    isTrafficMode(value.trafficMode) &&
    typeof value.alertActive === 'boolean' &&
    (value.alertSourceId === null || typeof value.alertSourceId === 'string') &&
    (value.alertTargetId === null || typeof value.alertTargetId === 'string') &&
    Array.isArray(value.interruptedEdgeIds) &&
    value.interruptedEdgeIds.every((id) => typeof id === 'string') &&
    Array.isArray(value.failedNodeIds) &&
    value.failedNodeIds.every((id) => typeof id === 'string')
  )
}

export function isPipelineSnapshot(value: unknown): value is PipelineSnapshot {
  if (!isRecord(value)) return false
  if (!Array.isArray(value.nodes) || !Array.isArray(value.edges)) return false
  if (!value.nodes.every(isNodeConfig) || !value.edges.every(isEdgeConfig)) return false
  if (value.backgroundColor !== undefined && !isHexColor(value.backgroundColor)) return false
  if (value.floorColor !== undefined && !isHexColor(value.floorColor)) return false
  if (value.labelColor !== undefined && !isHexColor(value.labelColor)) return false
  if (value.themeWindow !== undefined && !isHexColor(value.themeWindow)) return false
  if (value.themePanel !== undefined && !isHexColor(value.themePanel)) return false
  if (value.themeAccent !== undefined && !isHexColor(value.themeAccent)) return false
  if (
    value.labelFontSize !== undefined &&
    !(typeof value.labelFontSize === 'number' && Number.isFinite(value.labelFontSize))
  ) {
    return false
  }
  if (
    value.labelDistance !== undefined &&
    !(typeof value.labelDistance === 'number' && Number.isFinite(value.labelDistance))
  ) {
    return false
  }
  if (value.nodeSize !== undefined && !(typeof value.nodeSize === 'number' && Number.isFinite(value.nodeSize))) {
    return false
  }
  if (value.spinSpeed !== undefined && !(typeof value.spinSpeed === 'number' && Number.isFinite(value.spinSpeed))) {
    return false
  }
  if (
    value.nodeSpinSpeed !== undefined &&
    !(typeof value.nodeSpinSpeed === 'number' && Number.isFinite(value.nodeSpinSpeed))
  ) {
    return false
  }
  if (value.cameraView !== undefined && value.cameraView !== null && !isCameraView(value.cameraView)) return false
  if (
    value.activeRegion !== undefined &&
    (typeof value.activeRegion !== 'number' || !Number.isInteger(value.activeRegion) || value.activeRegion < 1 || value.activeRegion > 9)
  ) {
    return false
  }
  if (
    value.animationStops !== undefined &&
    (!Array.isArray(value.animationStops) ||
      !value.animationStops.every(
        (region) => typeof region === 'number' && Number.isInteger(region) && region >= 1 && region <= 9,
      ))
  ) {
    return false
  }
  if (value.animationLoop !== undefined && typeof value.animationLoop !== 'boolean') return false
  if (
    value.animationDuration !== undefined &&
    !(typeof value.animationDuration === 'number' && Number.isFinite(value.animationDuration))
  ) {
    return false
  }
  if (value.trafficMode !== undefined && !isTrafficMode(value.trafficMode)) return false
  if (value.viewMode !== undefined && !isViewMode(value.viewMode)) return false
  if (value.alertActive !== undefined && typeof value.alertActive !== 'boolean') return false
  if (value.alertSourceId !== undefined && value.alertSourceId !== null && typeof value.alertSourceId !== 'string') {
    return false
  }
  if (value.alertTargetId !== undefined && value.alertTargetId !== null && typeof value.alertTargetId !== 'string') {
    return false
  }
  if (value.autoRotate !== undefined && typeof value.autoRotate !== 'boolean') return false
  if (value.nodeSpin !== undefined && typeof value.nodeSpin !== 'boolean') return false
  if (value.snapToGrid !== undefined && typeof value.snapToGrid !== 'boolean') return false
  if (value.spacingGuides !== undefined && typeof value.spacingGuides !== 'boolean') return false
  if (value.lockZAxis !== undefined && typeof value.lockZAxis !== 'boolean') return false
  if (
    value.selectedSignal !== undefined &&
    value.selectedSignal !== null &&
    typeof value.selectedSignal !== 'string'
  ) {
    return false
  }
  if (
    value.interruptedEdgeIds !== undefined &&
    (!Array.isArray(value.interruptedEdgeIds) || !value.interruptedEdgeIds.every((id) => typeof id === 'string'))
  ) {
    return false
  }
  if (
    value.interruptEdgeId !== undefined &&
    value.interruptEdgeId !== null &&
    typeof value.interruptEdgeId !== 'string'
  ) {
    return false
  }
  if (
    value.failedNodeIds !== undefined &&
    (!Array.isArray(value.failedNodeIds) || !value.failedNodeIds.every((id) => typeof id === 'string'))
  ) {
    return false
  }
  if (value.failNodeId !== undefined && value.failNodeId !== null && typeof value.failNodeId !== 'string') {
    return false
  }
  if (value.randomFailures !== undefined && typeof value.randomFailures !== 'boolean') return false
  if (value.randomInterrupts !== undefined && typeof value.randomInterrupts !== 'boolean') return false
  if (value.randomNodeFailures !== undefined && typeof value.randomNodeFailures !== 'boolean') return false
  if (
    value.incidentSteps !== undefined &&
    (!Array.isArray(value.incidentSteps) || !value.incidentSteps.every(isIncidentStep))
  ) {
    return false
  }
  if (
    value.failureIntervalMin !== undefined &&
    !(typeof value.failureIntervalMin === 'number' && Number.isFinite(value.failureIntervalMin))
  ) {
    return false
  }
  if (
    value.failureIntervalMax !== undefined &&
    !(typeof value.failureIntervalMax === 'number' && Number.isFinite(value.failureIntervalMax))
  ) {
    return false
  }
  if (value.groupLabels !== undefined && (!Array.isArray(value.groupLabels) || !value.groupLabels.every(isGroupLabel))) {
    return false
  }

  const ids = new Set(value.nodes.map((node) => node.id))
  if (
    !value.edges.every(
      (edge) =>
        (edge.source ? ids.has(edge.source) : isVec3(edge.sourcePoint)) &&
        (edge.target ? ids.has(edge.target) : isVec3(edge.targetPoint)),
    )
  ) {
    return false
  }
  if (value.groupLabels?.some((label) => label.nodeIds.some((id) => !ids.has(id)))) return false
  return true
}

export function parsePipelineJson(raw: string): PipelineSnapshot {
  const parsed: unknown = JSON.parse(raw)
  if (isPipelineSnapshot(parsed)) {
    return {
      nodes: normalizeNodes(parsed.nodes),
      edges: normalizeEdges(parsed.edges),
      groupLabels: pruneGroupLabels(parsed.groupLabels ?? [], parsed.nodes, {
        color: parsed.labelColor ?? '#EDE6D9',
        fontSize: parsed.labelFontSize ?? 10,
      }),
      backgroundColor: parsed.backgroundColor,
      floorColor: parsed.floorColor,
      labelColor: parsed.labelColor,
      labelFontSize: parsed.labelFontSize,
      labelDistance: parsed.labelDistance,
      nodeSize: parsed.nodeSize,
      themeWindow: parsed.themeWindow,
      themePanel: parsed.themePanel,
      themeAccent: parsed.themeAccent,
      spinSpeed: parsed.spinSpeed,
      nodeSpinSpeed: parsed.nodeSpinSpeed,
      cameraView: parsed.cameraView,
      activeRegion: parsed.activeRegion,
      animationStops: parsed.animationStops,
      animationLoop: parsed.animationLoop,
      animationDuration: parsed.animationDuration,
      trafficMode: parsed.trafficMode,
      viewMode: parsed.viewMode,
      alertActive: parsed.alertActive,
      alertSourceId: parsed.alertSourceId,
      alertTargetId: parsed.alertTargetId,
      autoRotate: parsed.autoRotate,
      nodeSpin: parsed.nodeSpin,
      snapToGrid: parsed.snapToGrid,
      spacingGuides: parsed.spacingGuides,
      lockZAxis: parsed.lockZAxis,
      selectedSignal: parsed.selectedSignal,
      interruptedEdgeIds: parsed.interruptedEdgeIds,
      interruptEdgeId: parsed.interruptEdgeId,
      failedNodeIds: parsed.failedNodeIds,
      failNodeId: parsed.failNodeId,
      randomFailures: parsed.randomFailures,
      randomInterrupts: parsed.randomInterrupts ?? parsed.randomFailures,
      randomNodeFailures: parsed.randomNodeFailures,
      failureIntervalMin: parsed.failureIntervalMin,
      failureIntervalMax: parsed.failureIntervalMax,
      incidentSteps: parsed.incidentSteps,
    }
  }

  throw new Error('JSON must contain valid nodes and edges arrays.')
}
