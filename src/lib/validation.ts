import {
  FLOW_DIRECTIONS,
  NODE_ICONS,
  NODE_SHAPES,
  type CameraView,
  type DetailCanvas,
  type EdgeConfig,
  type FlowDirection,
  type GroupLabel,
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
import {
  DEFAULT_LABEL_COLOR,
  DEFAULT_LABEL_FONT_SIZE,
  DEFAULT_NODE_SIZE,
  MAX_IMPORT_BYTES,
  MAX_DETAIL_VIEWS,
  MAX_PIPELINE_EDGES,
  MAX_PIPELINE_GROUP_LABELS,
  MAX_PIPELINE_ID_LENGTH,
  MAX_PIPELINE_INCIDENT_STEPS,
  MAX_PIPELINE_LABEL_LENGTH,
  MAX_PIPELINE_NODE_TYPE_LENGTH,
  MAX_PIPELINE_NODES,
  MAX_PIPELINE_SIGNAL_TAG_LENGTH,
  MAX_PIPELINE_SUBTITLE_LENGTH,
  clampCameraView,
  clampLabelDistance,
  clampLabelFontSize,
  clampNodePosition,
  clampNodeSize,
  clampRegion,
  DEFAULT_REGION_COUNT,
  clampRegionCount,
  clampSpinSpeed,
  getRegionCount,
  setRegionLayout,
} from './constants'
import { isGroupLabel, pruneGroupLabels } from './groupLabels'
import { isEdgeKind } from './failover'
import { normalizeIncidentSteps } from './incidents'
import { isNodeKind, normalizeFailureIntervalRange } from './nodeFailover'
import { isLineStyle, isPacketShape, normalizeEdges, normalizeNodes } from './links'
import { MAX_ANIMATION_STOPS, clampAnimationDuration, clampAnimationStops } from './regionAnimation'
import { pruneDetailViews, stripInnerDetailFlags } from './detailViews'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isBoundedString(value: unknown, maxLength: number, allowEmpty = true): value is string {
  return typeof value === 'string' && value.length <= maxLength && (allowEmpty || value.length > 0)
}

function isIdList(value: unknown, maxItems: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maxItems &&
    value.every((id) => isBoundedString(id, MAX_PIPELINE_ID_LENGTH, false))
  )
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length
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
    isBoundedString(value.id, MAX_PIPELINE_ID_LENGTH, false) &&
    isBoundedString(value.label, MAX_PIPELINE_LABEL_LENGTH) &&
    isBoundedString(value.subtitle, MAX_PIPELINE_SUBTITLE_LENGTH) &&
    isHexColor(value.color) &&
    isNodeShape(value.shape) &&
    (value.icon === undefined || isNodeIcon(value.icon)) &&
    (value.nodeType === undefined || isBoundedString(value.nodeType, MAX_PIPELINE_NODE_TYPE_LENGTH)) &&
    isVec3(value.position) &&
    (value.hasPulseRing === undefined || typeof value.hasPulseRing === 'boolean') &&
    (value.hasAlertRing === undefined || typeof value.hasAlertRing === 'boolean') &&
    (value.kind === undefined || isNodeKind(value.kind)) &&
    (value.failoverFor === undefined || isBoundedString(value.failoverFor, MAX_PIPELINE_ID_LENGTH)) &&
    (value.failoverForIds === undefined || isIdList(value.failoverForIds, MAX_PIPELINE_NODES)) &&
    (value.hasDetailView === undefined || typeof value.hasDetailView === 'boolean')
  )
}

function isDetailCanvas(value: unknown): value is DetailCanvas {
  if (!isRecord(value)) return false
  if (!Array.isArray(value.nodes) || !Array.isArray(value.edges)) return false
  if (value.nodes.length > MAX_PIPELINE_NODES || value.edges.length > MAX_PIPELINE_EDGES) return false
  if (!value.nodes.every(isNodeConfig) || !value.edges.every(isEdgeConfig)) return false
  if (value.cameraView !== undefined && value.cameraView !== null && !isCameraView(value.cameraView)) return false
  if (
    value.groupLabels !== undefined &&
    (!Array.isArray(value.groupLabels) ||
      value.groupLabels.length > MAX_PIPELINE_GROUP_LABELS ||
      !value.groupLabels.every(isBoundedGroupLabel))
  ) {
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

export function isDetailViews(value: unknown, parentIds: Set<string>): value is Record<string, DetailCanvas> {
  if (!isRecord(value)) return false
  const keys = Object.keys(value)
  if (keys.length > MAX_DETAIL_VIEWS) return false
  return keys.every(
    (id) =>
      isBoundedString(id, MAX_PIPELINE_ID_LENGTH, false) &&
      parentIds.has(id) &&
      isDetailCanvas(value[id]),
  )
}

export function isEdgeConfig(value: unknown): value is EdgeConfig {
  if (!isRecord(value)) return false
  return (
    isBoundedString(value.id, MAX_PIPELINE_ID_LENGTH, false) &&
    isBoundedString(value.source, MAX_PIPELINE_ID_LENGTH) &&
    isBoundedString(value.target, MAX_PIPELINE_ID_LENGTH) &&
    (value.source ? value.sourcePoint === undefined || isVec3(value.sourcePoint) : isVec3(value.sourcePoint)) &&
    (value.target ? value.targetPoint === undefined || isVec3(value.targetPoint) : isVec3(value.targetPoint)) &&
    isHexColor(value.color) &&
    (value.responseColor === undefined || isHexColor(value.responseColor)) &&
    isVec3(value.curveOffset) &&
    isFiniteNumber(value.packetSpeed) &&
    isBoundedString(value.signalTag, MAX_PIPELINE_SIGNAL_TAG_LENGTH) &&
    isFlowDirection(value.flowDirection) &&
    (value.lineWidth === undefined || isFiniteNumber(value.lineWidth)) &&
    (value.lineStyle === undefined || isLineStyle(value.lineStyle)) &&
    (value.packetSize === undefined || isFiniteNumber(value.packetSize)) &&
    (value.packetShape === undefined || isPacketShape(value.packetShape)) &&
    (value.kind === undefined || isEdgeKind(value.kind)) &&
    (value.failoverFor === undefined || isBoundedString(value.failoverFor, MAX_PIPELINE_ID_LENGTH)) &&
    (value.failoverForIds === undefined || isIdList(value.failoverForIds, MAX_PIPELINE_EDGES))
  )
}

function isBoundedGroupLabel(value: unknown): value is GroupLabel {
  return (
    isGroupLabel(value) &&
    isBoundedString(value.id, MAX_PIPELINE_ID_LENGTH, false) &&
    isBoundedString(value.text, MAX_PIPELINE_LABEL_LENGTH) &&
    isIdList(value.nodeIds, MAX_PIPELINE_NODES)
  )
}

function isIncidentStep(value: unknown): value is IncidentStep {
  if (!isRecord(value)) return false
  return (
    isBoundedString(value.id, MAX_PIPELINE_ID_LENGTH, false) &&
    isBoundedString(value.label, MAX_PIPELINE_LABEL_LENGTH) &&
    isFiniteNumber(value.holdSeconds) &&
    isTrafficMode(value.trafficMode) &&
    typeof value.alertActive === 'boolean' &&
    (value.alertSourceId === null || isBoundedString(value.alertSourceId, MAX_PIPELINE_ID_LENGTH)) &&
    (value.alertTargetId === null || isBoundedString(value.alertTargetId, MAX_PIPELINE_ID_LENGTH)) &&
    isIdList(value.interruptedEdgeIds, MAX_PIPELINE_EDGES) &&
    isIdList(value.failedNodeIds, MAX_PIPELINE_NODES)
  )
}

export function isPipelineSnapshot(value: unknown): value is PipelineSnapshot {
  if (!isRecord(value)) return false
  if (!Array.isArray(value.nodes) || !Array.isArray(value.edges)) return false
  if (value.nodes.length > MAX_PIPELINE_NODES || value.edges.length > MAX_PIPELINE_EDGES) return false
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
    (typeof value.activeRegion !== 'number' || !Number.isInteger(value.activeRegion) || value.activeRegion < 1 || value.activeRegion > 25)
  ) {
    return false
  }
  if (
    value.regionCount !== undefined &&
    (typeof value.regionCount !== 'number' || clampRegionCount(value.regionCount) !== value.regionCount)
  ) {
    return false
  }
  if (
    value.animationStops !== undefined &&
    (!Array.isArray(value.animationStops) ||
      value.animationStops.length > MAX_ANIMATION_STOPS ||
      !value.animationStops.every(
        (region) => typeof region === 'number' && Number.isInteger(region) && region >= 1 && region <= 25,
      ))
  ) {
    return false
  }
  if (value.animationLoop !== undefined && typeof value.animationLoop !== 'boolean') return false
  if (value.animationSpin !== undefined && typeof value.animationSpin !== 'boolean') return false
  if (
    value.animationDuration !== undefined &&
    !(typeof value.animationDuration === 'number' && Number.isFinite(value.animationDuration))
  ) {
    return false
  }
  if (value.trafficMode !== undefined && !isTrafficMode(value.trafficMode)) return false
  if (value.viewMode !== undefined && !isViewMode(value.viewMode)) return false
  if (value.alertActive !== undefined && typeof value.alertActive !== 'boolean') return false
  if (
    value.alertSourceId !== undefined &&
    value.alertSourceId !== null &&
    !isBoundedString(value.alertSourceId, MAX_PIPELINE_ID_LENGTH)
  ) {
    return false
  }
  if (
    value.alertTargetId !== undefined &&
    value.alertTargetId !== null &&
    !isBoundedString(value.alertTargetId, MAX_PIPELINE_ID_LENGTH)
  ) {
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
    !isBoundedString(value.selectedSignal, MAX_PIPELINE_SIGNAL_TAG_LENGTH)
  ) {
    return false
  }
  if (
    value.interruptedEdgeIds !== undefined &&
    !isIdList(value.interruptedEdgeIds, MAX_PIPELINE_EDGES)
  ) {
    return false
  }
  if (
    value.interruptEdgeId !== undefined &&
    value.interruptEdgeId !== null &&
    !isBoundedString(value.interruptEdgeId, MAX_PIPELINE_ID_LENGTH)
  ) {
    return false
  }
  if (
    value.failedNodeIds !== undefined &&
    !isIdList(value.failedNodeIds, MAX_PIPELINE_NODES)
  ) {
    return false
  }
  if (
    value.failNodeId !== undefined &&
    value.failNodeId !== null &&
    !isBoundedString(value.failNodeId, MAX_PIPELINE_ID_LENGTH)
  ) {
    return false
  }
  if (value.randomFailures !== undefined && typeof value.randomFailures !== 'boolean') return false
  if (value.randomInterrupts !== undefined && typeof value.randomInterrupts !== 'boolean') return false
  if (value.randomNodeFailures !== undefined && typeof value.randomNodeFailures !== 'boolean') return false
  if (
    value.incidentSteps !== undefined &&
    (!Array.isArray(value.incidentSteps) ||
      value.incidentSteps.length > MAX_PIPELINE_INCIDENT_STEPS ||
      !value.incidentSteps.every(isIncidentStep))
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
  if (
    value.groupLabels !== undefined &&
    (!Array.isArray(value.groupLabels) ||
      value.groupLabels.length > MAX_PIPELINE_GROUP_LABELS ||
      !value.groupLabels.every(isBoundedGroupLabel))
  ) {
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
  if (value.detailViews !== undefined && !isDetailViews(value.detailViews, ids)) return false
  return true
}

function importedNode(node: NodeConfig, nodeSize: number): NodeConfig {
  return {
    id: node.id,
    label: node.label,
    subtitle: node.subtitle,
    color: node.color,
    shape: node.shape,
    ...(node.icon ? { icon: node.icon } : {}),
    ...(node.nodeType !== undefined ? { nodeType: node.nodeType } : {}),
    position: clampNodePosition(node.position, nodeSize),
    ...(node.hasPulseRing !== undefined ? { hasPulseRing: node.hasPulseRing } : {}),
    ...(node.hasAlertRing !== undefined ? { hasAlertRing: node.hasAlertRing } : {}),
    ...(node.kind !== undefined ? { kind: node.kind } : {}),
    ...(node.failoverFor !== undefined ? { failoverFor: node.failoverFor } : {}),
    ...(node.failoverForIds !== undefined ? { failoverForIds: [...node.failoverForIds] } : {}),
    ...(node.hasDetailView !== undefined ? { hasDetailView: node.hasDetailView } : {}),
  }
}

function importedDetailCanvas(canvas: DetailCanvas, nodeSize: number, labelColor: string, labelFontSize: number): DetailCanvas {
  const previousCount = getRegionCount()
  setRegionLayout(1)
  const nodes = stripInnerDetailFlags(
    normalizeNodes(canvas.nodes.map((node) => importedNode({ ...node, hasDetailView: undefined }, nodeSize))),
  )
  const imported: DetailCanvas = {
    nodes,
    edges: normalizeEdges(canvas.edges.map(importedEdge)),
    groupLabels: pruneGroupLabels(canvas.groupLabels ?? [], nodes, {
      color: labelColor,
      fontSize: labelFontSize,
    }),
    cameraView: canvas.cameraView ? clampCameraView(canvas.cameraView) : canvas.cameraView ?? null,
  }
  setRegionLayout(previousCount)
  return imported
}

function importedEdge(edge: EdgeConfig): EdgeConfig {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.sourcePoint ? { sourcePoint: [...edge.sourcePoint] as Vec3 } : {}),
    ...(edge.targetPoint ? { targetPoint: [...edge.targetPoint] as Vec3 } : {}),
    color: edge.color,
    ...(edge.responseColor !== undefined ? { responseColor: edge.responseColor } : {}),
    curveOffset: [...edge.curveOffset] as Vec3,
    packetSpeed: edge.packetSpeed,
    signalTag: edge.signalTag,
    flowDirection: edge.flowDirection,
    ...(edge.lineWidth !== undefined ? { lineWidth: edge.lineWidth } : {}),
    ...(edge.lineStyle !== undefined ? { lineStyle: edge.lineStyle } : {}),
    ...(edge.packetSize !== undefined ? { packetSize: edge.packetSize } : {}),
    ...(edge.packetShape !== undefined ? { packetShape: edge.packetShape } : {}),
    ...(edge.kind !== undefined ? { kind: edge.kind } : {}),
    ...(edge.failoverFor !== undefined ? { failoverFor: edge.failoverFor } : {}),
    ...(edge.failoverForIds !== undefined ? { failoverForIds: [...edge.failoverForIds] } : {}),
  }
}

function importedIncidentStep(step: IncidentStep): IncidentStep {
  return {
    id: step.id,
    label: step.label,
    holdSeconds: step.holdSeconds,
    trafficMode: step.trafficMode,
    alertActive: step.alertActive,
    alertSourceId: step.alertSourceId,
    alertTargetId: step.alertTargetId,
    interruptedEdgeIds: [...step.interruptedEdgeIds],
    failedNodeIds: [...step.failedNodeIds],
  }
}

export function parsePipelineJson(raw: string): PipelineSnapshot {
  if (utf8ByteLength(raw) > MAX_IMPORT_BYTES) {
    throw new Error('JSON file is too large. Use a file under 1 MB.')
  }
  const parsed: unknown = JSON.parse(raw)
  if (isRecord(parsed) && Array.isArray(parsed.nodes) && parsed.nodes.length > MAX_PIPELINE_NODES) {
    throw new Error(`JSON can include at most ${MAX_PIPELINE_NODES} nodes.`)
  }
  if (isRecord(parsed) && Array.isArray(parsed.edges) && parsed.edges.length > MAX_PIPELINE_EDGES) {
    throw new Error(`JSON can include at most ${MAX_PIPELINE_EDGES} edges.`)
  }
  if (isPipelineSnapshot(parsed)) {
    setRegionLayout(parsed.regionCount === undefined ? DEFAULT_REGION_COUNT : parsed.regionCount)
    const nodeSize = parsed.nodeSize === undefined ? DEFAULT_NODE_SIZE : clampNodeSize(parsed.nodeSize)
    const labelFontSize =
      parsed.labelFontSize === undefined ? undefined : clampLabelFontSize(parsed.labelFontSize)
    const failureRange =
      parsed.failureIntervalMin === undefined && parsed.failureIntervalMax === undefined
        ? null
        : normalizeFailureIntervalRange(parsed.failureIntervalMin, parsed.failureIntervalMax)
    const nodes = normalizeNodes(parsed.nodes.map((node) => importedNode(node, nodeSize)))
    return {
      nodes,
      edges: normalizeEdges(parsed.edges.map(importedEdge)),
      groupLabels: pruneGroupLabels(parsed.groupLabels ?? [], nodes, {
        color: parsed.labelColor ?? DEFAULT_LABEL_COLOR,
        fontSize: labelFontSize ?? DEFAULT_LABEL_FONT_SIZE,
      }),
      detailViews: parsed.detailViews
        ? pruneDetailViews(
            Object.fromEntries(
              Object.entries(parsed.detailViews).map(([id, canvas]) => [
                id,
                importedDetailCanvas(
                  canvas,
                  nodeSize,
                  parsed.labelColor ?? DEFAULT_LABEL_COLOR,
                  labelFontSize ?? DEFAULT_LABEL_FONT_SIZE,
                ),
              ]),
            ),
            nodes,
          )
        : undefined,
      backgroundColor: parsed.backgroundColor,
      floorColor: parsed.floorColor,
      labelColor: parsed.labelColor,
      labelFontSize,
      labelDistance: parsed.labelDistance === undefined ? undefined : clampLabelDistance(parsed.labelDistance),
      nodeSize: parsed.nodeSize === undefined ? undefined : nodeSize,
      themeWindow: parsed.themeWindow,
      themePanel: parsed.themePanel,
      themeAccent: parsed.themeAccent,
      spinSpeed: parsed.spinSpeed === undefined ? undefined : clampSpinSpeed(parsed.spinSpeed),
      nodeSpinSpeed: parsed.nodeSpinSpeed === undefined ? undefined : clampSpinSpeed(parsed.nodeSpinSpeed),
      cameraView: parsed.cameraView ? clampCameraView(parsed.cameraView) : parsed.cameraView,
      activeRegion: parsed.activeRegion === undefined ? undefined : clampRegion(parsed.activeRegion),
      regionCount: parsed.regionCount === undefined ? undefined : clampRegionCount(parsed.regionCount),
      animationStops: parsed.animationStops === undefined ? undefined : clampAnimationStops(parsed.animationStops),
      animationLoop: parsed.animationLoop,
      animationSpin: parsed.animationSpin,
      animationDuration:
        parsed.animationDuration === undefined ? undefined : clampAnimationDuration(parsed.animationDuration),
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
      interruptedEdgeIds: parsed.interruptedEdgeIds ? [...parsed.interruptedEdgeIds] : undefined,
      interruptEdgeId: parsed.interruptEdgeId,
      failedNodeIds: parsed.failedNodeIds ? [...parsed.failedNodeIds] : undefined,
      failNodeId: parsed.failNodeId,
      randomFailures: parsed.randomFailures,
      randomInterrupts: parsed.randomInterrupts ?? parsed.randomFailures,
      randomNodeFailures: parsed.randomNodeFailures,
      failureIntervalMin: failureRange?.failureIntervalMin,
      failureIntervalMax: failureRange?.failureIntervalMax,
      incidentSteps: parsed.incidentSteps
        ? normalizeIncidentSteps(parsed.incidentSteps.map(importedIncidentStep))
        : undefined,
    }
  }

  throw new Error('JSON must contain valid nodes and edges arrays.')
}
