import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { clonePreset, getPresetById, OBSERVABILITY_PRESET } from '../data/presets'
import { defaultAlertEndpoints, resolveAlertEndpoints } from '../lib/alerts'
import {
  pickRandomInterruptTarget,
  pruneInterruptedEdgeIds,
  resolveInterruptEdgeId,
} from '../lib/failover'
import { copySelection, pasteClipboard, pasteOffsetForRegion, type TopologyClipboard } from '../lib/clipboard'
import { alignNodes, distributeNodes, nudgeNodes, type AlignMode, type FloorAxis } from '../lib/layout'
import { captureIncidentStep, normalizeIncidentSteps } from '../lib/incidents'
import {
  DETAIL_SWAP_AT,
  detailTransitionProgress,
  shouldSkipDetailTransition,
  type DetailTransition,
} from '../lib/detailTransition'
import {
  DEFAULT_FAILURE_INTERVAL_MAX,
  DEFAULT_FAILURE_INTERVAL_MIN,
  defaultFailNodeId,
  normalizeFailureIntervalRange,
  normalizeNodes,
  pickRandomFailureTarget,
  pruneFailedNodeIds,
  resolveFailNodeId,
} from '../lib/nodeFailover'
import {
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_FLOOR_COLOR,
  DEFAULT_EDITOR_WIDTH,
  DEFAULT_LABEL_COLOR,
  DEFAULT_LABEL_DISTANCE,
  DEFAULT_LABEL_FONT_SIZE,
  DEFAULT_NODE_SIZE,
  DEFAULT_LINE_STYLE,
  DEFAULT_LINE_WIDTH,
  DEFAULT_PACKET_SHAPE,
  DEFAULT_PACKET_SIZE,
  DEFAULT_EXPORT_QUALITY,
  DEFAULT_RECORD_DURATION,
  DEFAULT_REGION,
  DEFAULT_REGION_COUNT,
  DEFAULT_SPIN_SPEED,
  MAX_DETAIL_VIEWS,
  MAX_PIPELINE_EDGES,
  STORAGE_KEY,
  clampCameraView,
  clampEditorWidth,
  clampLabelDistance,
  clampLabelFontSize,
  clampLabelPosition,
  clampNodePosition,
  clampNodeSize,
  clampRegion,
  clampRegionCount,
  clampSpinSpeed,
  clampWorldCoord,
  defaultCameraView,
  getRegionCount,
  regionAt,
  regionCenter,
  setRegionLayout,
} from '../lib/constants'
import {
  DEFAULT_ANIMATION_DURATION,
  MAX_ANIMATION_STOPS,
  REGION_FLY_DURATION,
  clampAnimationDuration,
  clampAnimationStops,
  isNearRegion,
  sampleActiveAnimation,
} from '../lib/regionAnimation'
import { createId } from '../lib/ids'
import {
  defaultGroupLabelPosition,
  isGroupLabel,
  pruneGroupLabels,
  syncGroupLabelsForNodes,
} from '../lib/groupLabels'
import { applyNodeTypeQuantity } from '../lib/nodeQuantity'
import { isEmbedPath } from '../lib/embed'
import { DEFAULT_THEME } from '../lib/theme'
import { derivedFloorHex } from '../lib/threeScene'
import { detachNodeFromEdges, FREE_EDGE_END } from '../lib/edgeGeometry'
import { vectorDrawEndsMatch, type VectorDrawEnd } from '../lib/vectorDraw'
import { normalizeEdges } from '../lib/links'
import {
  canOpenDetailView,
  captureDetailCanvas,
  cloneDetailViews,
  dropDetailView,
  emptyDetailCanvas,
  pruneDetailViews,
  remapDetailViews,
  stripInnerDetailFlags,
  writeDetailCanvas,
} from '../lib/detailViews'
import {
  isCameraView,
  isDetailViews,
  isExportQuality,
  isHexColor,
  isPipelineSnapshot,
  isRecordDuration,
  isTrafficMode,
  isViewMode,
} from '../lib/validation'
import type {
  CameraView,
  DetailCanvas,
  EdgeConfig,
  GroupLabel,
  IncidentStep,
  NodeConfig,
  ExportQuality,
  PipelineSnapshot,
  RecordDuration,
  TrafficMode,
  Vec3,
  ViewMode,
} from '../types/pipeline'
import { DEFAULT_RESPONSE_COLOR } from '../types/pipeline'

const MAX_HISTORY = 40

interface PipelineState {
  nodes: NodeConfig[]
  edges: EdgeConfig[]
  groupLabels: GroupLabel[]
  detailNodeId: string | null
  detailViews: Record<string, DetailCanvas>
  parentNodes: NodeConfig[]
  parentEdges: EdgeConfig[]
  parentGroupLabels: GroupLabel[]
  parentRegionCount: number
  parentActiveRegion: number
  parentCameraView: CameraView | null
  parentAlertSourceId: string | null
  parentAlertTargetId: string | null
  parentInterruptedEdgeIds: string[]
  parentInterruptEdgeId: string | null
  parentFailedNodeIds: string[]
  parentFailNodeId: string | null
  backgroundColor: string
  floorColor: string
  labelColor: string
  labelFontSize: number
  labelDistance: number
  nodeSize: number
  themeWindow: string
  themePanel: string
  themeAccent: string
  spinSpeed: number
  nodeSpinSpeed: number
  cameraView: CameraView | null
  cameraSyncId: number
  activeRegion: number
  regionCount: number
  animationStops: number[]
  animationLoop: boolean
  animationSpin: boolean
  animationDuration: number
  animationPlaying: boolean
  animationStartedAt: number
  animationPlaybackLoop: boolean
  animationPlaybackStops: number[] | null
  animationPlaybackDuration: number | null
  animationOrigin: { x: number; z: number }
  liveViewOrigin: { x: number; z: number }
  presetId: string
  savedPipelineId: string | null
  savedPipelineName: string | null
  embedMode: boolean
  selectedNodeId: string | null
  selectedNodeIds: string[]
  selectedEdgeId: string | null
  selectedLabelId: string | null
  selectionEpoch: number
  editMode: boolean
  vectorDrawMode: boolean
  editorWidth: number
  toolbarVisible: boolean
  trafficMode: TrafficMode
  viewMode: ViewMode
  exportQuality: ExportQuality
  recordDuration: RecordDuration
  alertActive: boolean
  alertSourceId: string | null
  alertTargetId: string | null
  autoRotate: boolean
  nodeSpin: boolean
  snapToGrid: boolean
  spacingGuides: boolean
  lockZAxis: boolean
  selectedSignal: string | null
  interruptedEdgeIds: string[]
  interruptEdgeId: string | null
  failedNodeIds: string[]
  failNodeId: string | null
  randomInterrupts: boolean
  randomNodeFailures: boolean
  failureIntervalMin: number
  failureIntervalMax: number
  incidentSteps: IncidentStep[]
  incidentPlaying: boolean
  incidentStepIndex: number
  history: PipelineSnapshot[]
  future: PipelineSnapshot[]
  clipboard: TopologyClipboard | null
  toast: string | null
  selectNode: (id: string | null) => void
  selectNodes: (ids: string[]) => void
  toggleNodeSelection: (id: string) => void
  selectEdge: (id: string | null) => void
  selectLabel: (id: string | null) => void
  setEditMode: (open: boolean) => void
  toggleEditMode: () => void
  setEditorWidth: (width: number) => void
  setToolbarVisible: (visible: boolean) => void
  toggleToolbar: () => void
  setTrafficMode: (mode: TrafficMode) => void
  toggleTrafficMode: () => void
  setViewMode: (mode: ViewMode) => void
  toggleViewMode: () => void
  setExportQuality: (quality: ExportQuality) => void
  setRecordDuration: (duration: RecordDuration) => void
  setAlertActive: (active: boolean) => void
  toggleAlert: () => void
  setAlertSourceId: (id: string | null) => void
  setAlertTargetId: (id: string | null) => void
  toggleAutoRotate: () => void
  toggleNodeSpin: () => void
  toggleSnapToGrid: () => void
  toggleSpacingGuides: () => void
  toggleLockZAxis: () => void
  setBackgroundColor: (color: string) => void
  setFloorColor: (color: string) => void
  setLabelColor: (color: string) => void
  setLabelFontSize: (size: number) => void
  setLabelDistance: (distance: number) => void
  setNodeSize: (size: number) => void
  setThemeWindow: (color: string) => void
  setThemePanel: (color: string) => void
  setThemeAccent: (color: string) => void
  setSpinSpeed: (speed: number) => void
  setNodeSpinSpeed: (speed: number) => void
  setCameraView: (view: CameraView) => void
  setRegionCount: (count: number) => void
  jumpToRegion: (region: number) => void
  flyToRegion: (region: number) => void
  setLiveViewOrigin: (origin: { x: number; z: number }) => void
  addAnimationStop: (region: number) => void
  removeAnimationStop: (index: number) => void
  removeLastAnimationStop: () => void
  clearAnimationStops: () => void
  setAnimationLoop: (loop: boolean) => void
  setAnimationSpin: (spin: boolean) => void
  setAnimationDuration: (duration: number) => void
  playRegionAnimation: (options?: { loop?: boolean }) => void
  stopRegionAnimation: () => void
  finishRegionAnimation: () => void
  setAnimationRegion: (region: number) => void
  setNodeDetailView: (id: string, enabled: boolean) => void
  enterDetailView: (id: string) => void
  leaveDetailView: () => void
  advanceDetailTransition: () => void
  detailTransition: DetailTransition | null
  setSelectedSignal: (signal: string | null) => void
  setInterruptEdgeId: (id: string | null) => void
  toggleInterruptFlow: () => void
  setEdgeInterrupted: (id: string, interrupted: boolean) => void
  setFailNodeId: (id: string | null) => void
  toggleFailNode: () => void
  setNodeFailed: (id: string, failed: boolean) => void
  toggleRandomInterrupts: () => void
  advanceRandomInterrupt: () => void
  toggleRandomNodeFailures: () => void
  advanceRandomNodeFailure: () => void
  setFailureIntervalMin: (value: number) => void
  setFailureIntervalMax: (value: number) => void
  addIncidentStep: (label?: string) => void
  removeIncidentStep: (id: string) => void
  playIncidentSequence: () => void
  stopIncidentSequence: () => void
  advanceIncidentSequence: () => void
  setToast: (message: string | null) => void
  addNode: () => void
  setNodeTypeQuantity: (typeName: string, quantity: number) => void
  addGroupLabel: (text: string) => void
  updateGroupLabel: (id: string, patch: Partial<Pick<GroupLabel, 'text' | 'nodeIds' | 'color' | 'fontSize'>>) => void
  toggleGroupLabelNode: (id: string, nodeId: string) => void
  moveGroupLabel: (id: string, position: Vec3) => void
  removeGroupLabel: (id: string) => void
  checkpointHistory: () => void
  moveNode: (id: string, position: Vec3) => void
  moveNodes: (updates: { id: string; position: Vec3 }[]) => void
  snapSelectedToHeight: (height: number) => void
  updateNode: (id: string, patch: Partial<NodeConfig>) => void
  removeNode: (id: string) => void
  addEdge: (source: string, target: string) => void
  addFreeEdge: () => void
  addDrawnEdge: (start: VectorDrawEnd, end: VectorDrawEnd) => void
  setVectorDrawMode: (on: boolean) => void
  toggleVectorDrawMode: () => void
  updateEdge: (id: string, patch: Partial<EdgeConfig>) => void
  removeEdge: (id: string) => void
  undo: () => void
  redo: () => void
  copySelection: () => void
  pasteClipboard: () => void
  duplicateSelection: () => void
  deleteSelection: () => void
  nudgeSelection: (delta: Vec3) => void
  alignSelection: (axis: FloorAxis, mode: AlignMode) => void
  distributeSelection: (axis: FloorAxis) => void
  resetToPreset: () => void
  loadPreset: (presetId: string) => void
  importSnapshot: (snapshot: PipelineSnapshot) => void
  loadSavedPipeline: (id: string, name: string, snapshot: PipelineSnapshot) => void
  loadSharedPipeline: (name: string, snapshot: PipelineSnapshot) => void
  setSavedPipeline: (id: string | null, name: string | null) => void
  exportSnapshot: () => PipelineSnapshot
}

function nodeSelection(ids: string[]): { selectedNodeIds: string[]; selectedNodeId: string | null } {
  const selectedNodeIds = [...new Set(ids)]
  return {
    selectedNodeIds,
    selectedNodeId: selectedNodeIds[selectedNodeIds.length - 1] ?? null,
  }
}

function readPresetId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('presetId' in value)) return null
  return typeof value.presetId === 'string' ? value.presetId : null
}

function readOptionalString(value: unknown, key: string): string | null | undefined {
  if (typeof value !== 'object' || value === null || !(key in value)) return undefined
  const field = (value as Record<string, unknown>)[key]
  if (field === null) return null
  return typeof field === 'string' ? field : undefined
}

function readBackgroundColor(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('backgroundColor' in value)) return null
  return isHexColor(value.backgroundColor) ? value.backgroundColor : null
}

function readFloorColor(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('floorColor' in value)) return null
  return isHexColor(value.floorColor) ? value.floorColor : null
}

function readLabelColor(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('labelColor' in value)) return null
  return isHexColor(value.labelColor) ? value.labelColor : null
}

function readThemeColor(value: unknown, key: 'themeWindow' | 'themePanel' | 'themeAccent'): string | null {
  if (typeof value !== 'object' || value === null || !(key in value)) return null
  const field = (value as Record<string, unknown>)[key]
  return typeof field === 'string' && isHexColor(field) ? field : null
}

function readLabelFontSize(value: unknown): number | null {
  if (typeof value !== 'object' || value === null || !('labelFontSize' in value)) return null
  return typeof value.labelFontSize === 'number' && Number.isFinite(value.labelFontSize)
    ? clampLabelFontSize(value.labelFontSize)
    : null
}

function readEditorWidth(value: unknown): number | null {
  if (typeof value !== 'object' || value === null || !('editorWidth' in value)) return null
  return typeof value.editorWidth === 'number' && Number.isFinite(value.editorWidth)
    ? clampEditorWidth(value.editorWidth)
    : null
}

function readSpinSpeed(value: unknown): number | null {
  if (typeof value !== 'object' || value === null || !('spinSpeed' in value)) return null
  return typeof value.spinSpeed === 'number' && Number.isFinite(value.spinSpeed)
    ? clampSpinSpeed(value.spinSpeed)
    : null
}

function readNodeSpinSpeed(value: unknown): number | null {
  if (typeof value !== 'object' || value === null || !('nodeSpinSpeed' in value)) return null
  return typeof value.nodeSpinSpeed === 'number' && Number.isFinite(value.nodeSpinSpeed)
    ? clampSpinSpeed(value.nodeSpinSpeed)
    : null
}

function readCameraView(value: unknown): CameraView | null {
  if (typeof value !== 'object' || value === null || !('cameraView' in value)) return null
  return isCameraView(value.cameraView) ? clampCameraView(value.cameraView) : null
}

function readBoolean(value: unknown, key: string): boolean | null {
  if (typeof value !== 'object' || value === null || !(key in value)) return null
  const field = (value as Record<string, unknown>)[key]
  return typeof field === 'boolean' ? field : null
}

function readTrafficMode(value: unknown): TrafficMode | null {
  if (typeof value !== 'object' || value === null || !('trafficMode' in value)) return null
  return isTrafficMode(value.trafficMode) ? value.trafficMode : null
}

function readViewMode(value: unknown): ViewMode | null {
  if (typeof value !== 'object' || value === null || !('viewMode' in value)) return null
  return isViewMode(value.viewMode) ? value.viewMode : null
}

function readSelectedSignal(value: unknown): string | null | undefined {
  if (typeof value !== 'object' || value === null || !('selectedSignal' in value)) return undefined
  if (value.selectedSignal === null) return null
  return typeof value.selectedSignal === 'string' ? value.selectedSignal : undefined
}

function persistedTopology(value: unknown): PipelineSnapshot | null {
  if (typeof value !== 'object' || value === null) return null
  const topology = {
    nodes: 'nodes' in value ? value.nodes : undefined,
    edges: 'edges' in value ? value.edges : undefined,
  }
  if (!isPipelineSnapshot(topology)) return null
  const groupLabels =
    'groupLabels' in value && Array.isArray(value.groupLabels) ? value.groupLabels.filter(isGroupLabel) : []
  const labelColor = readLabelColor(value) ?? DEFAULT_LABEL_COLOR
  const labelFontSize = readLabelFontSize(value) ?? DEFAULT_LABEL_FONT_SIZE
  return {
    ...topology,
    nodes: normalizeNodes(topology.nodes),
    edges: normalizeEdges(topology.edges),
    groupLabels: pruneGroupLabels(groupLabels, topology.nodes, { color: labelColor, fontSize: labelFontSize }),
  }
}

function snapshotOf(nodes: NodeConfig[], edges: EdgeConfig[], groupLabels: GroupLabel[]): PipelineSnapshot {
  return {
    nodes: structuredClone(nodes),
    edges: structuredClone(edges),
    groupLabels: structuredClone(groupLabels),
  }
}

function closedDetailState() {
  return {
    detailNodeId: null as string | null,
    parentNodes: [] as NodeConfig[],
    parentEdges: [] as EdgeConfig[],
    parentGroupLabels: [] as GroupLabel[],
    parentRegionCount: DEFAULT_REGION_COUNT,
    parentActiveRegion: DEFAULT_REGION,
    parentCameraView: null as CameraView | null,
    parentAlertSourceId: null as string | null,
    parentAlertTargetId: null as string | null,
    parentInterruptedEdgeIds: [] as string[],
    parentInterruptEdgeId: null as string | null,
    parentFailedNodeIds: [] as string[],
    parentFailNodeId: null as string | null,
  }
}

function parentFlowState(state: {
  detailNodeId: string | null
  alertSourceId: string | null
  alertTargetId: string | null
  interruptedEdgeIds: string[]
  interruptEdgeId: string | null
  failedNodeIds: string[]
  failNodeId: string | null
  parentAlertSourceId: string | null
  parentAlertTargetId: string | null
  parentInterruptedEdgeIds: string[]
  parentInterruptEdgeId: string | null
  parentFailedNodeIds: string[]
  parentFailNodeId: string | null
}) {
  if (!state.detailNodeId) {
    return {
      alertSourceId: state.alertSourceId,
      alertTargetId: state.alertTargetId,
      interruptedEdgeIds: state.interruptedEdgeIds,
      interruptEdgeId: state.interruptEdgeId,
      failedNodeIds: state.failedNodeIds,
      failNodeId: state.failNodeId,
    }
  }
  return {
    alertSourceId: state.parentAlertSourceId,
    alertTargetId: state.parentAlertTargetId,
    interruptedEdgeIds: state.parentInterruptedEdgeIds,
    interruptEdgeId: state.parentInterruptEdgeId,
    failedNodeIds: state.parentFailedNodeIds,
    failNodeId: state.parentFailNodeId,
  }
}

function assembledTopology(state: {
  nodes: NodeConfig[]
  edges: EdgeConfig[]
  groupLabels: GroupLabel[]
  regionCount: number
  activeRegion: number
  cameraView: CameraView | null
  detailNodeId: string | null
  detailViews: Record<string, DetailCanvas>
  parentNodes: NodeConfig[]
  parentEdges: EdgeConfig[]
  parentGroupLabels: GroupLabel[]
  parentRegionCount: number
  parentActiveRegion: number
  parentCameraView: CameraView | null
}) {
  if (!state.detailNodeId) {
    return {
      nodes: state.nodes,
      edges: state.edges,
      groupLabels: state.groupLabels,
      regionCount: state.regionCount,
      activeRegion: state.activeRegion,
      cameraView: state.cameraView,
      detailViews: pruneDetailViews(state.detailViews, state.nodes),
      detailNodeId: null as string | null,
    }
  }
  const detailViews = writeDetailCanvas(
    state.detailViews,
    state.detailNodeId,
    captureDetailCanvas(state.nodes, state.edges, state.groupLabels, state.cameraView),
  )
  return {
    nodes: state.parentNodes,
    edges: state.parentEdges,
    groupLabels: state.parentGroupLabels,
    regionCount: state.parentRegionCount,
    activeRegion: state.parentActiveRegion,
    cameraView: state.parentCameraView,
    detailViews: pruneDetailViews(detailViews, state.parentNodes),
    detailNodeId: state.detailNodeId,
  }
}

function withParentRegionLayout<T>(
  detailNodeId: string | null,
  parentRegionCount: number,
  read: () => T,
): T {
  const liveLayout = detailNodeId ? 1 : parentRegionCount
  setRegionLayout(parentRegionCount)
  try {
    return read()
  } finally {
    setRegionLayout(liveLayout)
  }
}

function sceneFromSnapshot(
  snapshot: PipelineSnapshot,
  current: {
    backgroundColor: string
    floorColor: string
    labelColor: string
    labelFontSize: number
    labelDistance: number
    nodeSize: number
    themeWindow: string
    themePanel: string
    themeAccent: string
    spinSpeed: number
    nodeSpinSpeed: number
    cameraView: CameraView | null
    cameraSyncId: number
    activeRegion: number
    regionCount: number
    animationStops: number[]
    animationLoop: boolean
    animationSpin: boolean
    animationDuration: number
    trafficMode: TrafficMode
    viewMode: ViewMode
    alertActive: boolean
    alertSourceId: string | null
    alertTargetId: string | null
    autoRotate: boolean
    nodeSpin: boolean
    snapToGrid: boolean
    spacingGuides: boolean
    lockZAxis: boolean
    selectedSignal: string | null
    interruptedEdgeIds: string[]
    interruptEdgeId: string | null
    failedNodeIds: string[]
    failNodeId: string | null
    randomInterrupts: boolean
    randomNodeFailures: boolean
    failureIntervalMin: number
    failureIntervalMax: number
    incidentSteps: IncidentStep[]
    edges: EdgeConfig[]
  },
) {
  const selectedSignal = snapshot.selectedSignal === undefined ? null : snapshot.selectedSignal
  const signalStillPresent =
    selectedSignal !== null && snapshot.edges.some((edge) => edge.signalTag === selectedSignal)
  const regionCount = setRegionLayout(
    snapshot.regionCount === undefined ? DEFAULT_REGION_COUNT : snapshot.regionCount,
  )
  const cameraView = snapshot.cameraView ? clampCameraView(snapshot.cameraView) : current.cameraView
  const activeRegion =
    snapshot.activeRegion !== undefined
      ? clampRegion(snapshot.activeRegion)
      : cameraView
        ? regionAt(cameraView.targetX ?? 0, cameraView.targetZ ?? 0)
        : clampRegion(current.activeRegion)
  return {
    backgroundColor: snapshot.backgroundColor ?? current.backgroundColor,
    floorColor:
      snapshot.floorColor ??
      (snapshot.backgroundColor ? derivedFloorHex(snapshot.backgroundColor) : current.floorColor),
    labelColor: snapshot.labelColor ?? current.labelColor,
    labelFontSize:
      snapshot.labelFontSize === undefined ? current.labelFontSize : clampLabelFontSize(snapshot.labelFontSize),
    labelDistance:
      snapshot.labelDistance === undefined ? current.labelDistance : clampLabelDistance(snapshot.labelDistance),
    nodeSize: snapshot.nodeSize === undefined ? current.nodeSize : clampNodeSize(snapshot.nodeSize),
    themeWindow: snapshot.themeWindow ?? current.themeWindow,
    themePanel: snapshot.themePanel ?? current.themePanel,
    themeAccent: snapshot.themeAccent ?? current.themeAccent,
    spinSpeed: snapshot.spinSpeed === undefined ? current.spinSpeed : clampSpinSpeed(snapshot.spinSpeed),
    nodeSpinSpeed:
      snapshot.nodeSpinSpeed === undefined
        ? snapshot.spinSpeed === undefined
          ? current.nodeSpinSpeed
          : clampSpinSpeed(snapshot.spinSpeed)
        : clampSpinSpeed(snapshot.nodeSpinSpeed),
    cameraView,
    cameraSyncId:
      snapshot.cameraView || snapshot.activeRegion !== undefined || snapshot.regionCount !== undefined
        ? current.cameraSyncId + 1
        : current.cameraSyncId,
    activeRegion,
    regionCount,
    animationStops:
      snapshot.animationStops === undefined
        ? clampAnimationStops(current.animationStops)
        : clampAnimationStops(snapshot.animationStops),
    animationLoop: snapshot.animationLoop ?? current.animationLoop,
    animationSpin: snapshot.animationSpin ?? current.animationSpin,
    animationDuration:
      snapshot.animationDuration === undefined
        ? current.animationDuration
        : clampAnimationDuration(snapshot.animationDuration),
    animationPlaying: false,
    animationPlaybackLoop: false,
    animationPlaybackStops: null,
    animationPlaybackDuration: null,
    liveViewOrigin: liveOriginFor(cameraView, activeRegion),
    trafficMode: snapshot.trafficMode ?? current.trafficMode,
    viewMode: snapshot.viewMode ?? current.viewMode,
    alertActive: snapshot.alertActive ?? current.alertActive,
    ...(() => {
      const endpoints = resolveAlertEndpoints(
        snapshot.nodes,
        snapshot.alertSourceId === undefined ? current.alertSourceId : snapshot.alertSourceId,
        snapshot.alertTargetId === undefined ? current.alertTargetId : snapshot.alertTargetId,
      )
      return { alertSourceId: endpoints.sourceId, alertTargetId: endpoints.targetId }
    })(),
    autoRotate: snapshot.autoRotate ?? current.autoRotate,
    nodeSpin: snapshot.nodeSpin ?? current.nodeSpin,
    snapToGrid: snapshot.snapToGrid ?? current.snapToGrid,
    spacingGuides: snapshot.spacingGuides ?? current.spacingGuides,
    lockZAxis: snapshot.lockZAxis ?? current.lockZAxis,
    selectedSignal: signalStillPresent ? selectedSignal : null,
    interruptedEdgeIds: pruneInterruptedEdgeIds(
      snapshot.interruptedEdgeIds === undefined ? current.interruptedEdgeIds : snapshot.interruptedEdgeIds,
      snapshot.edges,
    ),
    interruptEdgeId: resolveInterruptEdgeId(
      snapshot.edges,
      snapshot.interruptEdgeId === undefined ? current.interruptEdgeId : snapshot.interruptEdgeId,
    ),
    failedNodeIds: pruneFailedNodeIds(
      snapshot.failedNodeIds === undefined ? current.failedNodeIds : snapshot.failedNodeIds,
      snapshot.nodes,
    ),
    failNodeId: resolveFailNodeId(
      snapshot.nodes,
      snapshot.failNodeId === undefined ? current.failNodeId : snapshot.failNodeId,
    ),
    randomInterrupts: snapshot.randomInterrupts ?? snapshot.randomFailures ?? current.randomInterrupts,
    randomNodeFailures: snapshot.randomNodeFailures ?? current.randomNodeFailures,
    incidentSteps: normalizeIncidentSteps(snapshot.incidentSteps ?? current.incidentSteps),
    incidentPlaying: false,
    incidentStepIndex: 0,
    ...normalizeFailureIntervalRange(
      snapshot.failureIntervalMin === undefined ? current.failureIntervalMin : snapshot.failureIntervalMin,
      snapshot.failureIntervalMax === undefined ? current.failureIntervalMax : snapshot.failureIntervalMax,
    ),
    detailViews: pruneDetailViews(snapshot.detailViews, snapshot.nodes),
    ...closedDetailState(),
  }
}

function cleanLabelText(value: string): string {
  return value.trim().slice(0, 40)
}

function defaultNode(index: number, region: number): NodeConfig {
  const angle = index * 0.9
  const center = regionCenter(region)
  return {
    id: createId('node'),
    label: `Node ${index + 1}`,
    subtitle: 'Custom service',
    color: '#69BFE0',
    shape: 'box',
    position: clampNodePosition([center.x + Math.cos(angle) * 4, 0.2, center.z + Math.sin(angle) * 4]),
  }
}

function liveOriginFor(view: CameraView | null, region: number): { x: number; z: number } {
  const center = regionCenter(region)
  const targetX = view?.targetX
  const targetZ = view?.targetZ
  if (typeof targetX === 'number' && typeof targetZ === 'number' && regionAt(targetX, targetZ) === region) {
    return { x: targetX, z: targetZ }
  }
  return { x: center.x, z: center.z }
}

function cameraForRegion(view: CameraView | null, region: number, width = 1200): CameraView {
  const center = regionCenter(region)
  const base = view ? clampCameraView(view) : defaultCameraView(width)
  const framed = defaultCameraView(width)
  return clampCameraView({
    theta: base.theta,
    phi: base.phi,
    radius: framed.radius,
    targetX: center.x,
    targetZ: center.z,
  })
}

function colorsMatch(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

function defaultEdge(source: string, target: string, color: string): EdgeConfig {
  return {
    id: createId('edge'),
    source,
    target,
    color,
    responseColor: DEFAULT_RESPONSE_COLOR,
    curveOffset: [0, 1.2, 0] satisfies Vec3,
    packetSpeed: 0.35,
    signalTag: 'telemetry',
    flowDirection: 'forward',
    lineWidth: DEFAULT_LINE_WIDTH,
    lineStyle: DEFAULT_LINE_STYLE,
    packetSize: DEFAULT_PACKET_SIZE,
    packetShape: DEFAULT_PACKET_SHAPE,
  }
}

const initial = (() => {
  const cloned = clonePreset(OBSERVABILITY_PRESET)
  return { nodes: normalizeNodes(cloned.nodes), edges: cloned.edges }
})()

const embedMode = typeof window !== 'undefined' && isEmbedPath()

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (name: string) => data.get(name) ?? null,
    setItem: (name: string, value: string) => {
      data.set(name, value)
    },
    removeItem: (name: string) => {
      data.delete(name)
    },
  }
}

export const usePipelineStore = create<PipelineState>()(
  persist(
    (set, get) => {
      const pushHistory = () => {
        const { nodes, edges, groupLabels, history } = get()
        set({
          history: [...history.slice(-(MAX_HISTORY - 1)), snapshotOf(nodes, edges, groupLabels)],
          future: [],
        })
      }

      const commitEnterDetailView = (id: string, savedCameraView?: DetailTransition['savedCameraView']) => {
        const state = get()
        const node = state.nodes.find((entry) => entry.id === id)
        if (!canOpenDetailView(node, state.detailNodeId) || !node) return
        const canvas = state.detailViews[id] ?? emptyDetailCanvas()
        setRegionLayout(1)
        const cameraView = canvas.cameraView
          ? clampCameraView(canvas.cameraView)
          : cameraForRegion(state.cameraView, 1)
        const parentCameraView = savedCameraView ?? state.cameraView
        set({
          parentNodes: structuredClone(state.nodes),
          parentEdges: structuredClone(state.edges),
          parentGroupLabels: structuredClone(state.groupLabels),
          parentRegionCount: state.regionCount,
          parentActiveRegion: state.activeRegion,
          parentCameraView,
          parentAlertSourceId: state.alertSourceId,
          parentAlertTargetId: state.alertTargetId,
          parentInterruptedEdgeIds: [...state.interruptedEdgeIds],
          parentInterruptEdgeId: state.interruptEdgeId,
          parentFailedNodeIds: [...state.failedNodeIds],
          parentFailNodeId: state.failNodeId,
          detailNodeId: id,
          detailViews: state.detailViews[id]
            ? cloneDetailViews(state.detailViews)
            : { ...cloneDetailViews(state.detailViews), [id]: emptyDetailCanvas() },
          nodes: normalizeNodes(
            stripInnerDetailFlags(structuredClone(canvas.nodes)).map((entry) => ({
              ...entry,
              position: clampNodePosition(entry.position, state.nodeSize),
            })),
          ),
          edges: normalizeEdges(structuredClone(canvas.edges)),
          groupLabels: structuredClone(canvas.groupLabels ?? []),
          regionCount: 1,
          activeRegion: 1,
          cameraView,
          cameraSyncId: state.detailTransition ? state.cameraSyncId : state.cameraSyncId + 1,
          liveViewOrigin: liveOriginFor(cameraView, 1),
          animationPlaying: false,
          animationPlaybackLoop: false,
          animationPlaybackStops: null,
          animationPlaybackDuration: null,
          ...(() => {
            const innerNodes = stripInnerDetailFlags(canvas.nodes)
            const innerEdges = canvas.edges
            const endpoints = resolveAlertEndpoints(innerNodes, null, null)
            return {
              alertSourceId: endpoints.sourceId,
              alertTargetId: endpoints.targetId,
              interruptedEdgeIds: pruneInterruptedEdgeIds(state.interruptedEdgeIds, innerEdges),
              interruptEdgeId: resolveInterruptEdgeId(innerEdges, state.interruptEdgeId),
              failedNodeIds: pruneFailedNodeIds(state.failedNodeIds, innerNodes),
              failNodeId: resolveFailNodeId(innerNodes, state.failNodeId),
            }
          })(),
          history: [],
          future: [],
          ...nodeSelection([]),
          selectedEdgeId: null,
          selectedLabelId: null,
          vectorDrawMode: false,
        })
      }

      const commitLeaveDetailView = (savedCameraView?: DetailTransition['savedCameraView']) => {
        const state = get()
        if (!state.detailNodeId) return
        const detailViews = writeDetailCanvas(
          state.detailViews,
          state.detailNodeId,
          captureDetailCanvas(state.nodes, state.edges, state.groupLabels, savedCameraView ?? state.cameraView),
        )
        setRegionLayout(state.parentRegionCount)
        set({
          nodes: normalizeNodes(structuredClone(state.parentNodes)),
          edges: normalizeEdges(structuredClone(state.parentEdges)),
          groupLabels: structuredClone(state.parentGroupLabels),
          regionCount: state.parentRegionCount,
          activeRegion: state.parentActiveRegion,
          cameraView: state.parentCameraView,
          cameraSyncId: state.detailTransition ? state.cameraSyncId : state.cameraSyncId + 1,
          liveViewOrigin: liveOriginFor(state.parentCameraView, state.parentActiveRegion),
          detailViews,
          alertSourceId: state.parentAlertSourceId,
          alertTargetId: state.parentAlertTargetId,
          interruptedEdgeIds: [...state.parentInterruptedEdgeIds],
          interruptEdgeId: state.parentInterruptEdgeId,
          failedNodeIds: [...state.parentFailedNodeIds],
          failNodeId: state.parentFailNodeId,
          ...closedDetailState(),
          animationPlaying: false,
          animationPlaybackLoop: false,
          animationPlaybackStops: null,
          animationPlaybackDuration: null,
          history: [],
          future: [],
          ...nodeSelection([]),
          selectedEdgeId: null,
          selectedLabelId: null,
          vectorDrawMode: false,
        })
      }

      return {
        nodes: initial.nodes,
        edges: initial.edges,
        groupLabels: [],
        detailNodeId: null,
        detailTransition: null,
        detailViews: {},
        parentNodes: [],
        parentEdges: [],
        parentGroupLabels: [],
        parentRegionCount: DEFAULT_REGION_COUNT,
        parentActiveRegion: DEFAULT_REGION,
        parentCameraView: null,
        parentAlertSourceId: null,
        parentAlertTargetId: null,
        parentInterruptedEdgeIds: [],
        parentInterruptEdgeId: null,
        parentFailedNodeIds: [],
        parentFailNodeId: null,
        backgroundColor: DEFAULT_BACKGROUND_COLOR,
        floorColor: DEFAULT_FLOOR_COLOR,
        labelColor: DEFAULT_LABEL_COLOR,
        labelFontSize: DEFAULT_LABEL_FONT_SIZE,
        labelDistance: DEFAULT_LABEL_DISTANCE,
        nodeSize: DEFAULT_NODE_SIZE,
        themeWindow: DEFAULT_THEME.window,
        themePanel: DEFAULT_THEME.panel,
        themeAccent: DEFAULT_THEME.accent,
        spinSpeed: DEFAULT_SPIN_SPEED,
        nodeSpinSpeed: DEFAULT_SPIN_SPEED,
        cameraView: null,
        cameraSyncId: 0,
        activeRegion: DEFAULT_REGION,
        regionCount: DEFAULT_REGION_COUNT,
        animationStops: [],
        animationLoop: false,
        animationSpin: true,
        animationDuration: DEFAULT_ANIMATION_DURATION,
        animationPlaying: false,
        animationStartedAt: 0,
        animationPlaybackLoop: false,
        animationPlaybackStops: null,
        animationPlaybackDuration: null,
        animationOrigin: { x: 0, z: 0 },
        liveViewOrigin: { x: 0, z: 0 },
        presetId: OBSERVABILITY_PRESET.id,
        savedPipelineId: null,
        savedPipelineName: null,
        embedMode,
        selectedNodeId: null,
        selectedNodeIds: [],
        selectedEdgeId: null,
        selectedLabelId: null,
        selectionEpoch: 0,
        editMode: false,
        vectorDrawMode: false,
        editorWidth: DEFAULT_EDITOR_WIDTH,
        toolbarVisible: true,
        trafficMode: 'normal',
        viewMode: '3d',
        exportQuality: DEFAULT_EXPORT_QUALITY,
        recordDuration: DEFAULT_RECORD_DURATION,
        alertActive: false,
        alertSourceId: defaultAlertEndpoints(OBSERVABILITY_PRESET.nodes).sourceId,
        alertTargetId: defaultAlertEndpoints(OBSERVABILITY_PRESET.nodes).targetId,
        autoRotate: false,
        nodeSpin: false,
        snapToGrid: false,
        spacingGuides: true,
        lockZAxis: false,
        selectedSignal: null,
        interruptedEdgeIds: [],
        interruptEdgeId: resolveInterruptEdgeId(initial.edges, 'e-otel-vl'),
        failedNodeIds: [],
        failNodeId: defaultFailNodeId(initial.nodes),
        randomInterrupts: false,
        randomNodeFailures: false,
        failureIntervalMin: DEFAULT_FAILURE_INTERVAL_MIN,
        failureIntervalMax: DEFAULT_FAILURE_INTERVAL_MAX,
        incidentSteps: [],
        incidentPlaying: false,
        incidentStepIndex: 0,
        history: [],
        future: [],
        clipboard: null,
        toast: null,

        selectNode: (id) =>
          set({
            ...nodeSelection(id ? [id] : []),
            selectedEdgeId: null,
            selectedLabelId: null,
          }),
        selectNodes: (ids) =>
          set({
            ...nodeSelection(ids),
            selectedEdgeId: null,
            selectedLabelId: null,
            editMode: ids.length > 0 ? true : get().editMode,
          }),
        toggleNodeSelection: (id) => {
          const current = get().selectedNodeIds ?? []
          const next = current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]
          set({
            ...nodeSelection(next),
            selectedEdgeId: null,
            selectedLabelId: null,
          })
        },
        selectEdge: (id) =>
          set({
            selectedEdgeId: id,
            selectedLabelId: null,
            ...nodeSelection(id ? [] : get().selectedNodeIds),
          }),
        selectLabel: (id) =>
          set({
            selectedLabelId: id,
            selectedEdgeId: null,
            ...nodeSelection([]),
            selectionEpoch: get().selectionEpoch + 1,
            editMode: id && !get().embedMode ? true : get().editMode,
          }),
        setEditMode: (open) => {
          if (get().embedMode) return
          set({ editMode: open, vectorDrawMode: open ? get().vectorDrawMode : false })
        },
        toggleEditMode: () => {
          if (get().embedMode) return
          const editMode = !get().editMode
          set({ editMode, vectorDrawMode: editMode ? get().vectorDrawMode : false })
        },
        setVectorDrawMode: (on) => {
          if (get().embedMode) return
          set({
            vectorDrawMode: on,
            editMode: on ? true : get().editMode,
          })
        },
        toggleVectorDrawMode: () => {
          if (get().embedMode) return
          get().setVectorDrawMode(!get().vectorDrawMode)
        },
        setEditorWidth: (width) => set({ editorWidth: clampEditorWidth(width, window.innerWidth) }),
        setToolbarVisible: (visible) => set({ toolbarVisible: visible }),
        toggleToolbar: () => set({ toolbarVisible: !get().toolbarVisible }),
        setTrafficMode: (mode) => set({ trafficMode: mode }),
        toggleTrafficMode: () =>
          set({ trafficMode: get().trafficMode === 'normal' ? 'high' : 'normal' }),
        setViewMode: (mode) => set({ viewMode: mode }),
        toggleViewMode: () => {
          const activeRegion = clampRegion(get().activeRegion)
          const center = regionCenter(activeRegion)
          set({
            viewMode: get().viewMode === '3d' ? '2d' : '3d',
            liveViewOrigin: { x: center.x, z: center.z },
          })
        },
        setExportQuality: (quality) => set({ exportQuality: quality }),
        setRecordDuration: (duration) => set({ recordDuration: duration }),
        setAlertActive: (active) => set({ alertActive: active }),
        toggleAlert: () => {
          const state = get()
          if (!state.alertActive) {
            const sourceId = state.alertSourceId
            const targetId = state.alertTargetId
            const ids = new Set(state.nodes.map((node) => node.id))
            if (!sourceId || !targetId || sourceId === targetId || !ids.has(sourceId) || !ids.has(targetId)) {
              set({ toast: 'Choose different alert source and destination nodes.' })
              return
            }
            set({ alertActive: true })
            return
          }
          set({ alertActive: false })
        },
        setAlertSourceId: (id) => {
          const nodes = get().nodes
          if (id && !nodes.some((node) => node.id === id)) return
          set({
            alertSourceId: id,
            alertTargetId: id && id === get().alertTargetId ? null : get().alertTargetId,
          })
        },
        setAlertTargetId: (id) => {
          const nodes = get().nodes
          if (id && !nodes.some((node) => node.id === id)) return
          set({
            alertTargetId: id,
            alertSourceId: id && id === get().alertSourceId ? null : get().alertSourceId,
          })
        },
        toggleAutoRotate: () => set({ autoRotate: !get().autoRotate }),
        toggleNodeSpin: () => set({ nodeSpin: !get().nodeSpin }),
        toggleSnapToGrid: () => set({ snapToGrid: !get().snapToGrid }),
        toggleSpacingGuides: () => set({ spacingGuides: !get().spacingGuides }),
        toggleLockZAxis: () => set({ lockZAxis: !get().lockZAxis }),
        setBackgroundColor: (color) => set({ backgroundColor: color }),
        setFloorColor: (color) => set({ floorColor: color }),
        setLabelColor: (color) => set({ labelColor: color }),
        setLabelFontSize: (size) => set({ labelFontSize: clampLabelFontSize(size) }),
        setLabelDistance: (distance) => set({ labelDistance: clampLabelDistance(distance) }),
        setNodeSize: (size) => set({ nodeSize: clampNodeSize(size) }),
        setThemeWindow: (color) => set({ themeWindow: color }),
        setThemePanel: (color) => set({ themePanel: color }),
        setThemeAccent: (color) => set({ themeAccent: color }),
        setSpinSpeed: (speed) => set({ spinSpeed: clampSpinSpeed(speed) }),
        setNodeSpinSpeed: (speed) => set({ nodeSpinSpeed: clampSpinSpeed(speed) }),
        setCameraView: (view) => set({ cameraView: clampCameraView(view) }),
        setRegionCount: (count) => {
          const next = clampRegionCount(count)
          const state = get()
          if (state.detailNodeId) return
          if (next === state.regionCount && getRegionCount() === next) return
          const origin = state.liveViewOrigin
          const stopCenters = state.animationStops.map((stop) => regionCenter(stop))
          setRegionLayout(next)
          const activeRegion = regionAt(origin.x, origin.z)
          set({
            regionCount: next,
            nodes: normalizeNodes(
              state.nodes.map((node) => ({
                ...node,
                position: clampNodePosition(node.position, state.nodeSize),
              })),
            ),
            edges: normalizeEdges(state.edges),
            groupLabels: state.groupLabels.map((label) => ({
              ...label,
              position: clampLabelPosition(label.position),
            })),
            cameraView: cameraForRegion(state.cameraView, activeRegion),
            cameraSyncId: state.cameraSyncId + 1,
            activeRegion,
            animationStops: clampAnimationStops(stopCenters.map((center) => regionAt(center.x, center.z))),
            animationPlaying: false,
            animationPlaybackLoop: false,
            animationPlaybackStops: null,
            animationPlaybackDuration: null,
            liveViewOrigin: {
              x: clampWorldCoord(regionCenter(activeRegion).x),
              z: clampWorldCoord(regionCenter(activeRegion).z),
            },
          })
        },
        jumpToRegion: (region) => {
          if (get().detailTransition) return
          const activeRegion = clampRegion(region)
          const center = regionCenter(activeRegion)
          set({
            activeRegion,
            cameraView: cameraForRegion(get().cameraView, activeRegion),
            cameraSyncId: get().cameraSyncId + 1,
            animationPlaying: false,
            animationPlaybackLoop: false,
            animationPlaybackStops: null,
            animationPlaybackDuration: null,
            liveViewOrigin: { x: center.x, z: center.z },
          })
        },
        flyToRegion: (region) => {
          const target = clampRegion(region)
          const state = get()
          if (state.detailTransition) return
          if (!state.animationPlaying && state.activeRegion === target) return

          let origin = state.liveViewOrigin
          if (state.animationPlaying) {
            const sample = sampleActiveAnimation(
              state.animationPlaybackStops,
              state.animationStops,
              state.animationOrigin,
              (performance.now() - state.animationStartedAt) / 1000,
              state.animationPlaybackLoop,
              state.animationPlaybackDuration ?? state.animationDuration,
            )
            origin = { x: sample.x, z: sample.z }
          } else if (!Number.isFinite(origin.x) || !Number.isFinite(origin.z)) {
            const center = regionCenter(state.activeRegion)
            origin = { x: center.x, z: center.z }
          }

          if (!state.animationPlaying && isNearRegion(origin.x, origin.z, target) && regionAt(origin.x, origin.z) === target) {
            const center = regionCenter(target)
            set({
              activeRegion: target,
              cameraView: cameraForRegion(state.cameraView, target),
              cameraSyncId: state.cameraSyncId + 1,
              liveViewOrigin: { x: center.x, z: center.z },
            })
            return
          }

          set({
            animationPlaybackStops: [target],
            animationPlaybackDuration: REGION_FLY_DURATION,
            animationPlaying: true,
            animationStartedAt: performance.now(),
            animationPlaybackLoop: false,
            animationOrigin: { x: origin.x, z: origin.z },
            liveViewOrigin: { x: origin.x, z: origin.z },
          })
        },
        setLiveViewOrigin: (origin) => set({ liveViewOrigin: { x: origin.x, z: origin.z } }),
        addAnimationStop: (region) => {
          const next = clampRegion(region)
          const stops = get().animationStops
          if (stops[stops.length - 1] === next) return
          if (stops.length >= MAX_ANIMATION_STOPS) {
            set({ toast: `A path can include up to ${MAX_ANIMATION_STOPS} regions.` })
            return
          }
          const animationStops = clampAnimationStops([...stops, next])
          set({ animationStops })
        },
        removeAnimationStop: (index) => {
          const stops = get().animationStops
          if (!Number.isInteger(index) || index < 0 || index >= stops.length) return
          set({ animationStops: clampAnimationStops(stops.filter((_, stopIndex) => stopIndex !== index)) })
        },
        removeLastAnimationStop: () => set({ animationStops: get().animationStops.slice(0, -1) }),
        clearAnimationStops: () =>
          set({
            animationStops: [],
            animationPlaying: false,
            animationPlaybackLoop: false,
            animationPlaybackStops: null,
            animationPlaybackDuration: null,
          }),
        setAnimationLoop: (loop) => set({ animationLoop: loop }),
        setAnimationSpin: (spin) => set({ animationSpin: spin }),
        setAnimationDuration: (duration) => set({ animationDuration: clampAnimationDuration(duration) }),
        playRegionAnimation: (options) => {
          if (get().detailNodeId || get().detailTransition) return
          const stops = clampAnimationStops(get().animationStops)
          if (stops.length < 2) {
            set({ toast: 'Add at least two regions to play an animation.' })
            return
          }
          const origin = get().liveViewOrigin
          set({
            animationStops: stops,
            animationPlaying: true,
            animationStartedAt: performance.now(),
            animationPlaybackLoop: options?.loop ?? get().animationLoop,
            animationPlaybackStops: null,
            animationPlaybackDuration: null,
            animationOrigin: { x: origin.x, z: origin.z },
          })
        },
        stopRegionAnimation: () => {
          if (!get().animationPlaying) return
          const region = clampRegion(get().activeRegion)
          const center = regionCenter(region)
          set({
            animationPlaying: false,
            animationPlaybackLoop: false,
            animationPlaybackStops: null,
            animationPlaybackDuration: null,
            cameraView: cameraForRegion(get().cameraView, region),
            cameraSyncId: get().cameraSyncId + 1,
            liveViewOrigin: { x: center.x, z: center.z },
          })
        },
        finishRegionAnimation: () => {
          if (!get().animationPlaying) return
          if (get().animationPlaybackLoop) {
            set({ animationStartedAt: performance.now() })
            return
          }
          const stops = get().animationPlaybackStops ?? get().animationStops
          const region = clampRegion(stops[stops.length - 1] ?? get().activeRegion)
          const center = regionCenter(region)
          set({
            activeRegion: region,
            animationPlaying: false,
            animationPlaybackLoop: false,
            animationPlaybackStops: null,
            animationPlaybackDuration: null,
            cameraView: cameraForRegion(get().cameraView, region),
            cameraSyncId: get().cameraSyncId + 1,
            liveViewOrigin: { x: center.x, z: center.z },
          })
        },
        setNodeDetailView: (id, enabled) => {
          const state = get()
          if (state.detailNodeId || state.embedMode) return
          const node = state.nodes.find((entry) => entry.id === id)
          if (!node) return
          if (enabled && !state.detailViews[id] && Object.keys(state.detailViews).length >= MAX_DETAIL_VIEWS) {
            set({ toast: `A pipeline can include at most ${MAX_DETAIL_VIEWS} detailed views.` })
            return
          }
          pushHistory()
          const detailViews = enabled && !state.detailViews[id]
            ? { ...cloneDetailViews(state.detailViews), [id]: emptyDetailCanvas() }
            : cloneDetailViews(state.detailViews)
          set({
            nodes: normalizeNodes(
              state.nodes.map((entry) => (entry.id === id ? { ...entry, hasDetailView: enabled } : entry)),
            ),
            detailViews,
            presetId: 'custom',
          })
        },

        enterDetailView: (id) => {
          const state = get()
          if (state.detailTransition) return
          const node = state.nodes.find((entry) => entry.id === id)
          if (!canOpenDetailView(node, state.detailNodeId) || !node) return
          get().stopRegionAnimation()
          if (shouldSkipDetailTransition()) {
            commitEnterDetailView(id)
            return
          }
          set({
            detailTransition: {
              kind: 'enter',
              nodeId: id,
              nodeX: node.position[0],
              nodeZ: node.position[2],
              startedAt: performance.now(),
              swapped: false,
              savedCameraView: state.cameraView ? clampCameraView(state.cameraView) : null,
            },
          })
        },

        leaveDetailView: () => {
          const state = get()
          if (state.detailTransition || !state.detailNodeId) return
          const host = state.parentNodes.find((node) => node.id === state.detailNodeId)
          if (shouldSkipDetailTransition()) {
            commitLeaveDetailView()
            return
          }
          set({
            detailTransition: {
              kind: 'leave',
              nodeId: state.detailNodeId,
              nodeX: host?.position[0] ?? 0,
              nodeZ: host?.position[2] ?? 0,
              startedAt: performance.now(),
              swapped: false,
              savedCameraView: state.cameraView ? clampCameraView(state.cameraView) : null,
            },
          })
        },

        advanceDetailTransition: () => {
          const transition = get().detailTransition
          if (!transition) return
          const progress = detailTransitionProgress(transition.startedAt)
          if (!transition.swapped && progress >= DETAIL_SWAP_AT) {
            if (transition.kind === 'enter') commitEnterDetailView(transition.nodeId, transition.savedCameraView)
            else commitLeaveDetailView(transition.savedCameraView)
            set({ detailTransition: { ...transition, swapped: true } })
          }
          if (detailTransitionProgress(transition.startedAt) < 1) return
          const live = get()
          const cameraView = live.cameraView
          set({
            detailTransition: null,
            cameraSyncId: live.cameraSyncId + 1,
            liveViewOrigin: liveOriginFor(cameraView, live.activeRegion),
          })
        },

        setAnimationRegion: (region) => {
          const activeRegion = clampRegion(region)
          if (get().activeRegion === activeRegion) return
          set({ activeRegion })
        },
        setSelectedSignal: (signal) => set({ selectedSignal: signal }),

        setInterruptEdgeId: (id) =>
          set({ interruptEdgeId: resolveInterruptEdgeId(get().edges, id) }),

        toggleInterruptFlow: () => {
          const edgeId = resolveInterruptEdgeId(get().edges, get().interruptEdgeId)
          if (!edgeId) {
            set({ toast: 'Choose a vector to interrupt.' })
            return
          }
          const interrupted = get().interruptedEdgeIds.includes(edgeId)
          set({
            interruptEdgeId: edgeId,
            interruptedEdgeIds: interrupted
              ? get().interruptedEdgeIds.filter((id) => id !== edgeId)
              : [...get().interruptedEdgeIds, edgeId],
          })
        },

        setEdgeInterrupted: (id, interrupted) => {
          const edge = get().edges.find((entry) => entry.id === id)
          if (!edge || edge.kind === 'failover') {
            set({ toast: 'Choose a primary vector to interrupt.' })
            return
          }
          const current = get().interruptedEdgeIds
          set({
            interruptEdgeId: id,
            interruptedEdgeIds: interrupted
              ? current.includes(id)
                ? current
                : [...current, id]
              : current.filter((entry) => entry !== id),
          })
        },
        setFailNodeId: (id) => set({ failNodeId: resolveFailNodeId(get().nodes, id) }),

        toggleFailNode: () => {
          const nodeId = resolveFailNodeId(get().nodes, get().failNodeId)
          if (!nodeId) {
            set({ toast: 'Choose a node to fail.' })
            return
          }
          const failed = get().failedNodeIds.includes(nodeId)
          set({
            failNodeId: nodeId,
            failedNodeIds: failed
              ? get().failedNodeIds.filter((id) => id !== nodeId)
              : [...get().failedNodeIds, nodeId],
          })
        },

        setNodeFailed: (id, failed) => {
          if (!get().nodes.some((node) => node.id === id)) {
            set({ toast: 'Choose a node to fail.' })
            return
          }
          const current = get().failedNodeIds
          set({
            failNodeId: id,
            failedNodeIds: failed
              ? current.includes(id)
                ? current
                : [...current, id]
              : current.filter((entry) => entry !== id),
          })
        },

        toggleRandomInterrupts: () => {
          const next = !get().randomInterrupts
          set({
            randomInterrupts: next,
            interruptedEdgeIds: next ? get().interruptedEdgeIds : [],
            toast: next ? 'Random flow interrupts started.' : 'Random flow interrupts stopped.',
          })
        },

        advanceRandomInterrupt: () => {
          if (!get().randomInterrupts) return
          if (get().interruptedEdgeIds.length > 0) {
            set({ interruptedEdgeIds: [] })
            return
          }
          const nextId = pickRandomInterruptTarget(get().edges, get().interruptedEdgeIds)
          if (!nextId) {
            set({ toast: 'No vector available to interrupt.' })
            return
          }
          set({
            interruptEdgeId: nextId,
            interruptedEdgeIds: [nextId],
          })
        },

        setFailureIntervalMin: (value) =>
          set(normalizeFailureIntervalRange(value, get().failureIntervalMax)),

        setFailureIntervalMax: (value) =>
          set(normalizeFailureIntervalRange(get().failureIntervalMin, value)),

        toggleRandomNodeFailures: () => {
          const next = !get().randomNodeFailures
          set({
            randomNodeFailures: next,
            failedNodeIds: next ? get().failedNodeIds : [],
            toast: next ? 'Random node failures started.' : 'Random node failures stopped.',
          })
        },

        advanceRandomNodeFailure: () => {
          if (!get().randomNodeFailures) return
          if (get().failedNodeIds.length > 0) {
            set({ failedNodeIds: [] })
            return
          }
          const nextId = pickRandomFailureTarget(get().nodes, get().failedNodeIds)
          if (!nextId) {
            set({ toast: 'No node available to fail.' })
            return
          }
          set({
            failNodeId: nextId,
            failedNodeIds: [nextId],
          })
        },

        addIncidentStep: (label) => {
          const state = get()
          const step = captureIncidentStep(state, label ?? `Step ${state.incidentSteps.length + 1}`)
          set({
            incidentSteps: [...state.incidentSteps, step],
            toast: `Saved incident step ${step.label}.`,
          })
        },

        removeIncidentStep: (id) => {
          set({
            incidentSteps: get().incidentSteps.filter((step) => step.id !== id),
            incidentPlaying: false,
          })
        },

        playIncidentSequence: () => {
          const steps = get().incidentSteps
          const first = steps[0]
          if (!first) {
            set({ toast: 'Add at least one incident step.' })
            return
          }
          set({
            incidentPlaying: true,
            incidentStepIndex: 0,
            trafficMode: first.trafficMode,
            alertActive: first.alertActive,
            alertSourceId: first.alertSourceId,
            alertTargetId: first.alertTargetId,
            interruptedEdgeIds: pruneInterruptedEdgeIds(first.interruptedEdgeIds, get().edges),
            failedNodeIds: pruneFailedNodeIds(first.failedNodeIds, get().nodes),
          })
        },

        stopIncidentSequence: () => set({ incidentPlaying: false }),

        advanceIncidentSequence: () => {
          const state = get()
          if (!state.incidentPlaying) return
          const nextIndex = state.incidentStepIndex + 1
          const next = state.incidentSteps[nextIndex]
          if (!next) {
            set({ incidentPlaying: false })
            return
          }
          set({
            incidentStepIndex: nextIndex,
            trafficMode: next.trafficMode,
            alertActive: next.alertActive,
            alertSourceId: next.alertSourceId,
            alertTargetId: next.alertTargetId,
            interruptedEdgeIds: pruneInterruptedEdgeIds(next.interruptedEdgeIds, state.edges),
            failedNodeIds: pruneFailedNodeIds(next.failedNodeIds, state.nodes),
          })
        },

        setToast: (message) => set({ toast: message }),

        addNode: () => {
          pushHistory()
          const node = defaultNode(get().nodes.length, get().activeRegion)
          const nodes = [...get().nodes, node]
          set({
            nodes,
            failNodeId: resolveFailNodeId(nodes, get().failNodeId),
            groupLabels: pruneGroupLabels(get().groupLabels, nodes),
            ...nodeSelection([node.id]),
            selectedEdgeId: null,
            selectedLabelId: null,
            editMode: true,
            vectorDrawMode: false,
            presetId: 'custom',
          })
        },

        setNodeTypeQuantity: (typeName, quantity) => {
          const result = applyNodeTypeQuantity(get().nodes, get().edges, typeName, quantity, get().activeRegion)
          if ('error' in result) {
            set({ toast: result.error })
            return
          }
          pushHistory()
          const remainingIds = new Set(result.nodes.map((node) => node.id))
          const keptSelection = get().selectedNodeIds.filter((id) => remainingIds.has(id))
          const regionMembers = result.nodes.filter(
            (node) =>
              node.nodeType === result.typeName && regionAt(node.position[0], node.position[2]) === get().activeRegion,
          )
          const fallbackId = regionMembers[regionMembers.length - 1]?.id
          set({
            nodes: normalizeNodes(result.nodes),
            edges: normalizeEdges(result.edges),
            interruptedEdgeIds: pruneInterruptedEdgeIds(get().interruptedEdgeIds, result.edges),
            interruptEdgeId: resolveInterruptEdgeId(result.edges, get().interruptEdgeId),
            failedNodeIds: pruneFailedNodeIds(get().failedNodeIds, result.nodes),
            failNodeId: resolveFailNodeId(result.nodes, get().failNodeId),
            groupLabels: syncGroupLabelsForNodes(get().groupLabels, get().nodes, result.nodes),
            ...nodeSelection(keptSelection.length > 0 ? keptSelection : fallbackId ? [fallbackId] : []),
            selectedEdgeId: null,
            selectedLabelId: null,
            editMode: true,
            presetId: 'custom',
            toast: `Created ${result.quantity} ${result.typeName}`,
          })
        },

        addGroupLabel: (text) => {
          const cleaned = cleanLabelText(text)
          if (!cleaned) {
            set({ toast: 'Enter a label name.' })
            return
          }
          pushHistory()
          const label: GroupLabel = {
            id: createId('label'),
            text: cleaned,
            nodeIds: [],
            position: clampLabelPosition((() => {
              const fallback = defaultGroupLabelPosition(get().groupLabels.length)
              const center = regionCenter(get().activeRegion)
              return [fallback[0] + center.x, fallback[1], fallback[2] + center.z]
            })()),
            color: get().labelColor,
            fontSize: clampLabelFontSize(get().labelFontSize),
          }
          set({
            groupLabels: [...get().groupLabels, label],
            selectedLabelId: label.id,
            selectedEdgeId: null,
            ...nodeSelection([]),
            selectionEpoch: get().selectionEpoch + 1,
            editMode: true,
            vectorDrawMode: false,
            presetId: 'custom',
            toast: `Created label ${cleaned}. Drag it in the scene to place it.`,
          })
        },

        updateGroupLabel: (id, patch) => {
          set({
            groupLabels: get().groupLabels.map((label) =>
              label.id === id
                ? {
                    ...label,
                    text: patch.text === undefined ? label.text : cleanLabelText(patch.text) || label.text,
                    nodeIds: patch.nodeIds ?? label.nodeIds,
                    color: patch.color ?? label.color,
                    fontSize: patch.fontSize === undefined ? label.fontSize : clampLabelFontSize(patch.fontSize),
                  }
                : label,
            ),
            presetId: 'custom',
          })
        },

        toggleGroupLabelNode: (id, nodeId) => {
          pushHistory()
          set({
            groupLabels: get().groupLabels.map((label) => {
              if (label.id !== id) return label
              const tagged = label.nodeIds.includes(nodeId)
              return {
                ...label,
                nodeIds: tagged ? label.nodeIds.filter((entry) => entry !== nodeId) : [...label.nodeIds, nodeId],
              }
            }),
            presetId: 'custom',
          })
        },

        moveGroupLabel: (id, position) => {
          const label = get().groupLabels.find((entry) => entry.id === id)
          if (!label) return
          const next = clampLabelPosition(position)
          const delta: Vec3 = [
            next[0] - label.position[0],
            next[1] - label.position[1],
            next[2] - label.position[2],
          ]
          const tagged = new Set(label.nodeIds)
          set({
            groupLabels: get().groupLabels.map((entry) => (entry.id === id ? { ...entry, position: next } : entry)),
            nodes:
              tagged.size === 0
                ? get().nodes
                : get().nodes.map((node) =>
                    tagged.has(node.id)
                      ? {
                          ...node,
                          position: clampNodePosition(
                            [node.position[0] + delta[0], node.position[1] + delta[1], node.position[2] + delta[2]],
                            get().nodeSize,
                          ),
                        }
                      : node,
                  ),
            presetId: 'custom',
          })
        },

        removeGroupLabel: (id) => {
          pushHistory()
          set({
            groupLabels: get().groupLabels.filter((label) => label.id !== id),
            selectedLabelId: get().selectedLabelId === id ? null : get().selectedLabelId,
            presetId: 'custom',
          })
        },

        checkpointHistory: () => {
          pushHistory()
        },

        moveNode: (id, position) => {
          get().moveNodes([{ id, position }])
        },

        moveNodes: (updates) => {
          const nodeSize = get().nodeSize
          const positions = new Map(
            updates.map((update) => [update.id, clampNodePosition(update.position, nodeSize)]),
          )
          set({
            nodes: get().nodes.map((node) => {
              const position = positions.get(node.id)
              return position ? { ...node, position } : node
            }),
            presetId: 'custom',
          })
        },

        snapSelectedToHeight: (height) => {
          const ids = get().selectedNodeIds ?? []
          if (ids.length < 2) {
            set({ toast: 'Select two or more nodes to snap.' })
            return
          }
          if (!Number.isFinite(height)) {
            set({ toast: 'Enter a valid height.' })
            return
          }
          pushHistory()
          const nodeSize = get().nodeSize
          const y = clampNodePosition([0, height, 0], nodeSize)[1]
          const selected = new Set(ids)
          set({
            nodes: get().nodes.map((node) =>
              selected.has(node.id)
                ? { ...node, position: clampNodePosition([node.position[0], y, node.position[2]], nodeSize) }
                : node,
            ),
            presetId: 'custom',
            toast: `Snapped ${ids.length} nodes to height ${y.toFixed(2)}.`,
          })
        },

        updateNode: (id, patch) => {
          const previous = get().nodes.find((node) => node.id === id)
          const nextColor = patch.color
          const colorChanged =
            previous !== undefined &&
            typeof nextColor === 'string' &&
            !colorsMatch(nextColor, previous.color)
          const { hasDetailView: _ignored, ...safePatch } = patch
          const nextPatch = get().detailNodeId ? safePatch : patch

          set({
            nodes: normalizeNodes(get().nodes.map((node) => (node.id === id ? { ...node, ...nextPatch, id } : node))),
            edges: colorChanged
              ? get().edges.map((edge) => {
                  if (edge.source !== id && edge.target !== id) return edge
                  return {
                    ...edge,
                    color: nextColor,
                    responseColor:
                      edge.responseColor && previous && colorsMatch(edge.responseColor, previous.color)
                        ? nextColor
                        : edge.responseColor,
                  }
                })
              : get().edges,
            presetId: 'custom',
          })
        },

        removeNode: (id) => {
          pushHistory()
          const removed = get().nodes.find((node) => node.id === id)
          const nextNodes = get().nodes.filter((node) => node.id !== id)
          const detailViews = get().detailNodeId ? get().detailViews : dropDetailView(get().detailViews, id)
          const nextEdges = normalizeEdges(
            removed ? detachNodeFromEdges(get().edges, removed) : get().edges.filter((edge) => edge.source !== id && edge.target !== id),
          )
          const nextGroupLabels = pruneGroupLabels(get().groupLabels, nextNodes)
          set({
            nodes: normalizeNodes(nextNodes),
            edges: nextEdges,
            detailViews,
            interruptedEdgeIds: pruneInterruptedEdgeIds(get().interruptedEdgeIds, nextEdges),
            interruptEdgeId: resolveInterruptEdgeId(nextEdges, get().interruptEdgeId),
            failedNodeIds: pruneFailedNodeIds(get().failedNodeIds, nextNodes),
            failNodeId: resolveFailNodeId(nextNodes, get().failNodeId === id ? null : get().failNodeId),
            groupLabels: nextGroupLabels,
            selectedLabelId:
              get().selectedLabelId && nextGroupLabels.some((label) => label.id === get().selectedLabelId)
                ? get().selectedLabelId
                : null,
            ...nodeSelection(get().selectedNodeIds.filter((entry) => entry !== id)),
            ...(() => {
              const remaining = get().nodes.filter((node) => node.id !== id)
              const endpoints = resolveAlertEndpoints(
                remaining,
                get().alertSourceId === id ? null : get().alertSourceId,
                get().alertTargetId === id ? null : get().alertTargetId,
              )
              return { alertSourceId: endpoints.sourceId, alertTargetId: endpoints.targetId }
            })(),
            presetId: 'custom',
          })
        },

        addEdge: (source, target) => {
          if (source === target) {
            set({ toast: 'Choose two different nodes for a connection.' })
            return
          }
          const exists = get().edges.some(
            (edge) =>
              (edge.source === source && edge.target === target) ||
              (edge.source === target && edge.target === source),
          )
          if (exists) {
            set({ toast: 'Those nodes are already connected.' })
            return
          }
          pushHistory()
          const sourceColor = get().nodes.find((node) => node.id === source)?.color ?? '#69BFE0'
          const edge = defaultEdge(source, target, sourceColor)
          const edges = [...get().edges, edge]
          set({
            edges,
            interruptEdgeId: resolveInterruptEdgeId(edges, get().interruptEdgeId),
            selectedEdgeId: edge.id,
            ...nodeSelection([]),
            editMode: true,
            vectorDrawMode: false,
            presetId: 'custom',
          })
        },

        addFreeEdge: () => {
          pushHistory()
          const origin = regionCenter(get().activeRegion)
          const edge = normalizeEdges([
            {
              ...defaultEdge(FREE_EDGE_END, FREE_EDGE_END, '#69BFE0'),
              sourcePoint: [origin.x - 2.2, 0.2, origin.z - 0.4],
              targetPoint: [origin.x + 2.2, 0.2, origin.z + 0.8],
              curveOffset: [0, 0.45, 0],
            },
          ])[0]
          if (!edge) return
          const edges = [...get().edges, edge]
          set({
            edges,
            interruptEdgeId: resolveInterruptEdgeId(edges, get().interruptEdgeId),
            selectedEdgeId: edge.id,
            ...nodeSelection([]),
            editMode: true,
            vectorDrawMode: false,
            presetId: 'custom',
          })
        },

        addDrawnEdge: (start, end) => {
          if (vectorDrawEndsMatch(start, end)) {
            set({ toast: start.nodeId || end.nodeId ? 'Choose two different nodes for a connection.' : 'Draw a longer vector.' })
            return
          }
          if (start.nodeId && end.nodeId) {
            const exists = get().edges.some(
              (edge) =>
                (edge.source === start.nodeId && edge.target === end.nodeId) ||
                (edge.source === end.nodeId && edge.target === start.nodeId),
            )
            if (exists) {
              set({ toast: 'Those nodes are already connected.' })
              return
            }
          }
          if (get().edges.length >= MAX_PIPELINE_EDGES) {
            set({ toast: `A pipeline can have at most ${MAX_PIPELINE_EDGES} vectors.` })
            return
          }
          pushHistory()
          const sourceColor = start.nodeId
            ? (get().nodes.find((node) => node.id === start.nodeId)?.color ?? '#69BFE0')
            : '#69BFE0'
          const source = start.nodeId ?? FREE_EDGE_END
          const target = end.nodeId ?? FREE_EDGE_END
          const edge = normalizeEdges([
            {
              ...defaultEdge(source, target, sourceColor),
              ...(start.nodeId ? {} : { sourcePoint: start.point }),
              ...(end.nodeId ? {} : { targetPoint: end.point }),
              curveOffset: [0, 0.45, 0],
            },
          ])[0]
          if (!edge) return
          const edges = [...get().edges, edge]
          set({
            edges,
            interruptEdgeId: resolveInterruptEdgeId(edges, get().interruptEdgeId),
            selectedEdgeId: edge.id,
            selectedLabelId: null,
            ...nodeSelection([]),
            selectionEpoch: get().selectionEpoch + 1,
            editMode: true,
            vectorDrawMode: true,
            presetId: 'custom',
          })
        },

        updateEdge: (id, patch) => {
          const current = get().edges.find((edge) => edge.id === id)
          if (!current) return
          const next = { ...current, ...patch, id }
          if (next.source && next.target && next.source === next.target) {
            set({ toast: 'Choose two different nodes for a connection.' })
            return
          }
          const edges = normalizeEdges(get().edges.map((edge) => (edge.id === id ? next : edge)))
          set({
            edges,
            interruptedEdgeIds: pruneInterruptedEdgeIds(get().interruptedEdgeIds, edges),
            interruptEdgeId: resolveInterruptEdgeId(edges, get().interruptEdgeId),
            presetId: 'custom',
          })
        },

        removeEdge: (id) => {
          pushHistory()
          const edges = normalizeEdges(get().edges.filter((edge) => edge.id !== id))
          set({
            edges,
            interruptedEdgeIds: pruneInterruptedEdgeIds(get().interruptedEdgeIds, edges),
            interruptEdgeId: resolveInterruptEdgeId(edges, get().interruptEdgeId),
            selectedEdgeId: get().selectedEdgeId === id ? null : get().selectedEdgeId,
            presetId: 'custom',
          })
        },

        undo: () => {
          const { history, future, nodes, edges, groupLabels } = get()
          const previous = history[history.length - 1]
          if (!previous) {
            set({ toast: 'Nothing to undo.' })
            return
          }
          set({
            nodes: normalizeNodes(structuredClone(previous.nodes)),
            edges: structuredClone(previous.edges),
            groupLabels: structuredClone(previous.groupLabels ?? []),
            history: history.slice(0, -1),
            future: [...future, snapshotOf(nodes, edges, groupLabels)],
            interruptedEdgeIds: pruneInterruptedEdgeIds(get().interruptedEdgeIds, previous.edges),
            interruptEdgeId: resolveInterruptEdgeId(previous.edges, get().interruptEdgeId),
            failedNodeIds: pruneFailedNodeIds(get().failedNodeIds, previous.nodes),
            failNodeId: resolveFailNodeId(previous.nodes, get().failNodeId),
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedLabelId: null,
            presetId: 'custom',
          })
        },

        redo: () => {
          const { history, future, nodes, edges, groupLabels } = get()
          const next = future[future.length - 1]
          if (!next) {
            set({ toast: 'Nothing to redo.' })
            return
          }
          set({
            nodes: normalizeNodes(structuredClone(next.nodes)),
            edges: structuredClone(next.edges),
            groupLabels: structuredClone(next.groupLabels ?? []),
            history: [...history, snapshotOf(nodes, edges, groupLabels)],
            future: future.slice(0, -1),
            interruptedEdgeIds: pruneInterruptedEdgeIds(get().interruptedEdgeIds, next.edges),
            interruptEdgeId: resolveInterruptEdgeId(next.edges, get().interruptEdgeId),
            failedNodeIds: pruneFailedNodeIds(get().failedNodeIds, next.nodes),
            failNodeId: resolveFailNodeId(next.nodes, get().failNodeId),
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedLabelId: null,
            presetId: 'custom',
          })
        },

        copySelection: () => {
          const state = get()
          const clipboard = copySelection(
            state.nodes,
            state.edges,
            state.groupLabels,
            state.selectedNodeIds,
            state.selectedEdgeId,
          )
          if (!clipboard) {
            set({ toast: 'Select a node or vector to copy.' })
            return
          }
          set({ clipboard, toast: 'Copied selection.' })
        },

        pasteClipboard: () => {
          const clipboard = get().clipboard
          if (!clipboard) {
            set({ toast: 'Nothing to paste.' })
            return
          }
          pushHistory()
          const pasted = pasteClipboard(clipboard, pasteOffsetForRegion(clipboard, get().activeRegion))
          const pastedNodes = get().detailNodeId
            ? stripInnerDetailFlags(pasted.nodes)
            : pasted.nodes
          const idMap = new Map(clipboard.nodes.map((node, index) => [node.id, pastedNodes[index]?.id ?? node.id]))
          const clonedViews = get().detailNodeId ? {} : remapDetailViews(get().detailViews, idMap)
          const detailViews = { ...cloneDetailViews(get().detailViews), ...clonedViews }
          const nodes = normalizeNodes([...get().nodes, ...pastedNodes])
          const edges = normalizeEdges([...get().edges, ...pasted.edges])
          set({
            nodes,
            edges,
            detailViews: pruneDetailViews(detailViews, get().detailNodeId ? get().parentNodes : nodes),
            groupLabels: [...get().groupLabels, ...pasted.groupLabels],
            ...nodeSelection(pasted.nodes.map((node) => node.id)),
            selectedEdgeId: pasted.nodes.length === 0 ? (pasted.edges[0]?.id ?? null) : null,
            selectedLabelId: null,
            presetId: 'custom',
            toast: 'Pasted selection.',
          })
        },

        duplicateSelection: () => {
          get().copySelection()
          get().pasteClipboard()
        },

        deleteSelection: () => {
          const state = get()
          if (state.selectedEdgeId) {
            state.removeEdge(state.selectedEdgeId)
            return
          }
          if (state.selectedLabelId) {
            state.removeGroupLabel(state.selectedLabelId)
            return
          }
          if (state.selectedNodeIds.length === 0) {
            set({ toast: 'Nothing selected to delete.' })
            return
          }
          for (const id of [...state.selectedNodeIds]) get().removeNode(id)
        },

        nudgeSelection: (delta) => {
          const state = get()
          if (state.selectedNodeIds.length === 0) return
          pushHistory()
          set({
            nodes: nudgeNodes(
              state.nodes,
              state.selectedNodeIds,
              delta,
              state.nodeSize,
              state.lockZAxis && state.viewMode === '3d',
            ),
            presetId: 'custom',
          })
        },

        alignSelection: (axis, mode) => {
          const state = get()
          if (state.selectedNodeIds.length < 2) {
            set({ toast: 'Select at least two nodes to align.' })
            return
          }
          pushHistory()
          set({
            nodes: alignNodes(state.nodes, state.selectedNodeIds, axis, mode, state.nodeSize),
            presetId: 'custom',
          })
        },

        distributeSelection: (axis) => {
          const state = get()
          if (state.selectedNodeIds.length < 3) {
            set({ toast: 'Select at least three nodes to distribute.' })
            return
          }
          pushHistory()
          set({
            nodes: distributeNodes(state.nodes, state.selectedNodeIds, axis, state.nodeSize),
            presetId: 'custom',
          })
        },

        resetToPreset: () => {
          pushHistory()
          const cloned = clonePreset(OBSERVABILITY_PRESET)
          setRegionLayout(DEFAULT_REGION_COUNT)
          set({
            nodes: normalizeNodes(cloned.nodes),
            edges: cloned.edges,
            groupLabels: [],
            detailViews: {},
            detailTransition: null,
            ...closedDetailState(),
            backgroundColor: DEFAULT_BACKGROUND_COLOR,
            floorColor: DEFAULT_FLOOR_COLOR,
            labelColor: DEFAULT_LABEL_COLOR,
            labelFontSize: DEFAULT_LABEL_FONT_SIZE,
            labelDistance: DEFAULT_LABEL_DISTANCE,
            nodeSize: DEFAULT_NODE_SIZE,
            themeWindow: DEFAULT_THEME.window,
            themePanel: DEFAULT_THEME.panel,
            themeAccent: DEFAULT_THEME.accent,
            spinSpeed: DEFAULT_SPIN_SPEED,
            nodeSpinSpeed: DEFAULT_SPIN_SPEED,
            cameraView: null,
            cameraSyncId: get().cameraSyncId + 1,
            activeRegion: DEFAULT_REGION,
            regionCount: DEFAULT_REGION_COUNT,
            animationStops: [],
            animationLoop: false,
            animationSpin: true,
            animationDuration: DEFAULT_ANIMATION_DURATION,
            animationPlaying: false,
            animationPlaybackLoop: false,
            animationPlaybackStops: null,
            animationPlaybackDuration: null,
            liveViewOrigin: { x: 0, z: 0 },
            presetId: OBSERVABILITY_PRESET.id,
            savedPipelineId: null,
            savedPipelineName: null,
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedLabelId: null,
            selectedSignal: null,
            interruptedEdgeIds: [],
            interruptEdgeId: resolveInterruptEdgeId(cloned.edges, 'e-otel-vl'),
            failedNodeIds: [],
            failNodeId: defaultFailNodeId(cloned.nodes),
            randomInterrupts: false,
            randomNodeFailures: false,
            incidentSteps: [],
            incidentPlaying: false,
            incidentStepIndex: 0,
            future: [],
            alertActive: false,
            alertSourceId: defaultAlertEndpoints(OBSERVABILITY_PRESET.nodes).sourceId,
            alertTargetId: defaultAlertEndpoints(OBSERVABILITY_PRESET.nodes).targetId,
            trafficMode: 'normal',
            viewMode: '3d',
            autoRotate: false,
            nodeSpin: false,
            snapToGrid: false,
            spacingGuides: true,
            lockZAxis: false,
            editMode: false,
            vectorDrawMode: false,
            toolbarVisible: true,
            toast: 'Restored Observability Pipeline preset.',
          })
        },

        loadPreset: (presetId) => {
          const preset = getPresetById(presetId)
          if (!preset) return
          pushHistory()
          const cloned = clonePreset(preset)
          setRegionLayout(DEFAULT_REGION_COUNT)
          set({
            nodes: normalizeNodes(cloned.nodes),
            edges: cloned.edges,
            groupLabels: [],
            detailViews: {},
            detailTransition: null,
            ...closedDetailState(),
            regionCount: DEFAULT_REGION_COUNT,
            backgroundColor: DEFAULT_BACKGROUND_COLOR,
            floorColor: DEFAULT_FLOOR_COLOR,
            labelColor: DEFAULT_LABEL_COLOR,
            labelFontSize: DEFAULT_LABEL_FONT_SIZE,
            labelDistance: DEFAULT_LABEL_DISTANCE,
            nodeSize: DEFAULT_NODE_SIZE,
            themeWindow: DEFAULT_THEME.window,
            themePanel: DEFAULT_THEME.panel,
            themeAccent: DEFAULT_THEME.accent,
            spinSpeed: DEFAULT_SPIN_SPEED,
            nodeSpinSpeed: DEFAULT_SPIN_SPEED,
            presetId: preset.id,
            savedPipelineId: null,
            savedPipelineName: null,
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedLabelId: null,
            vectorDrawMode: false,
            selectedSignal: null,
            interruptedEdgeIds: [],
            interruptEdgeId: resolveInterruptEdgeId(cloned.edges, null),
            failedNodeIds: [],
            failNodeId: defaultFailNodeId(cloned.nodes),
            randomInterrupts: false,
            randomNodeFailures: false,
            incidentSteps: [],
            incidentPlaying: false,
            incidentStepIndex: 0,
            future: [],
            alertActive: false,
            alertSourceId: defaultAlertEndpoints(cloned.nodes).sourceId,
            alertTargetId: defaultAlertEndpoints(cloned.nodes).targetId,
            autoRotate: false,
            nodeSpin: false,
            snapToGrid: false,
            spacingGuides: true,
            lockZAxis: false,
            editMode: get().editMode,
            toast: `Loaded ${preset.name}.`,
          })
        },

        importSnapshot: (snapshot) => {
          pushHistory()
          const nodeSize = snapshot.nodeSize === undefined ? get().nodeSize : clampNodeSize(snapshot.nodeSize)
          set({
            ...sceneFromSnapshot(snapshot, get()),
            nodes: normalizeNodes(
              structuredClone(snapshot.nodes).map((node) => ({
                ...node,
                position: clampNodePosition(node.position, nodeSize),
              })),
            ),
            edges: normalizeEdges(structuredClone(snapshot.edges)),
            groupLabels: pruneGroupLabels(structuredClone(snapshot.groupLabels ?? []), snapshot.nodes, {
              color: snapshot.labelColor ?? get().labelColor,
              fontSize: snapshot.labelFontSize ?? get().labelFontSize,
            }),
            detailViews: pruneDetailViews(snapshot.detailViews, snapshot.nodes),
            detailTransition: null,
            ...closedDetailState(),
            presetId: 'custom',
            savedPipelineId: null,
            savedPipelineName: null,
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedLabelId: null,
            vectorDrawMode: false,
            toast: 'Imported topology JSON.',
          })
        },

        loadSavedPipeline: (id, name, snapshot) => {
          pushHistory()
          const nodeSize = snapshot.nodeSize === undefined ? get().nodeSize : clampNodeSize(snapshot.nodeSize)
          set({
            ...sceneFromSnapshot(snapshot, get()),
            nodes: normalizeNodes(
              structuredClone(snapshot.nodes).map((node) => ({
                ...node,
                position: clampNodePosition(node.position, nodeSize),
              })),
            ),
            edges: normalizeEdges(structuredClone(snapshot.edges)),
            groupLabels: pruneGroupLabels(structuredClone(snapshot.groupLabels ?? []), snapshot.nodes, {
              color: snapshot.labelColor ?? get().labelColor,
              fontSize: snapshot.labelFontSize ?? get().labelFontSize,
            }),
            detailViews: pruneDetailViews(snapshot.detailViews, snapshot.nodes),
            detailTransition: null,
            ...closedDetailState(),
            presetId: 'custom',
            savedPipelineId: id,
            savedPipelineName: name,
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedLabelId: null,
            vectorDrawMode: false,
            toast: `Loaded ${name}.`,
          })
        },

        loadSharedPipeline: (name, snapshot) => {
          const nodeSize = snapshot.nodeSize === undefined ? get().nodeSize : clampNodeSize(snapshot.nodeSize)
          set({
            ...sceneFromSnapshot(snapshot, get()),
            nodes: normalizeNodes(
              structuredClone(snapshot.nodes).map((node) => ({
                ...node,
                position: clampNodePosition(node.position, nodeSize),
              })),
            ),
            edges: normalizeEdges(structuredClone(snapshot.edges)),
            groupLabels: pruneGroupLabels(structuredClone(snapshot.groupLabels ?? []), snapshot.nodes, {
              color: snapshot.labelColor ?? get().labelColor,
              fontSize: snapshot.labelFontSize ?? get().labelFontSize,
            }),
            detailViews: pruneDetailViews(snapshot.detailViews, snapshot.nodes),
            detailTransition: null,
            ...closedDetailState(),
            presetId: 'custom',
            savedPipelineId: null,
            savedPipelineName: name,
            embedMode: true,
            editMode: false,
            toolbarVisible: false,
            ...nodeSelection([]),
            selectedEdgeId: null,
            selectedLabelId: null,
            vectorDrawMode: false,
            toast: null,
          })
        },

        setSavedPipeline: (id, name) => set({ savedPipelineId: id, savedPipelineName: name }),

        exportSnapshot: () => {
          const state = get()
          const assembled = assembledTopology(state)
          return withParentRegionLayout(state.detailNodeId, assembled.regionCount, () => ({
            ...snapshotOf(assembled.nodes, assembled.edges, assembled.groupLabels),
            detailViews: assembled.detailViews,
            backgroundColor: state.backgroundColor,
            floorColor: isHexColor(state.floorColor) ? state.floorColor : derivedFloorHex(state.backgroundColor),
            labelColor: state.labelColor,
            labelFontSize: clampLabelFontSize(state.labelFontSize),
            labelDistance: clampLabelDistance(state.labelDistance),
            nodeSize: clampNodeSize(state.nodeSize),
            themeWindow: state.themeWindow,
            themePanel: state.themePanel,
            themeAccent: state.themeAccent,
            spinSpeed: clampSpinSpeed(state.spinSpeed),
            nodeSpinSpeed: clampSpinSpeed(state.nodeSpinSpeed),
            cameraView: assembled.cameraView ? clampCameraView(assembled.cameraView) : null,
            activeRegion: clampRegion(assembled.activeRegion),
            regionCount: clampRegionCount(assembled.regionCount),
            animationStops: clampAnimationStops(state.animationStops),
            animationLoop: state.animationLoop,
            animationSpin: state.animationSpin,
            animationDuration: clampAnimationDuration(state.animationDuration),
            trafficMode: state.trafficMode,
            viewMode: state.viewMode,
            alertActive: state.alertActive,
            alertSourceId: parentFlowState(state).alertSourceId,
            alertTargetId: parentFlowState(state).alertTargetId,
            autoRotate: state.autoRotate,
            nodeSpin: state.nodeSpin,
            snapToGrid: state.snapToGrid,
            spacingGuides: state.spacingGuides,
            lockZAxis: state.lockZAxis,
            selectedSignal: state.selectedSignal,
            interruptedEdgeIds: pruneInterruptedEdgeIds(parentFlowState(state).interruptedEdgeIds, assembled.edges),
            interruptEdgeId: resolveInterruptEdgeId(assembled.edges, parentFlowState(state).interruptEdgeId),
            failedNodeIds: pruneFailedNodeIds(parentFlowState(state).failedNodeIds, assembled.nodes),
            failNodeId: resolveFailNodeId(assembled.nodes, parentFlowState(state).failNodeId),
            randomInterrupts: state.randomInterrupts,
            randomNodeFailures: state.randomNodeFailures,
            failureIntervalMin: state.failureIntervalMin,
            failureIntervalMax: state.failureIntervalMax,
            incidentSteps: state.incidentSteps,
          }))
        },
      }
    },
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => (embedMode ? memoryStorage() : localStorage)),
      partialize: (state) => {
        const assembled = assembledTopology(state)
        return withParentRegionLayout(state.detailNodeId, assembled.regionCount, () => ({
          nodes: assembled.nodes,
          edges: assembled.edges,
          groupLabels: assembled.groupLabels,
          detailViews: assembled.detailViews,
          detailNodeId: assembled.detailNodeId,
          presetId: state.presetId,
          savedPipelineId: state.savedPipelineId,
          savedPipelineName: state.savedPipelineName,
          backgroundColor: isHexColor(state.backgroundColor) ? state.backgroundColor : DEFAULT_BACKGROUND_COLOR,
          floorColor: isHexColor(state.floorColor) ? state.floorColor : derivedFloorHex(state.backgroundColor),
          labelColor: isHexColor(state.labelColor) ? state.labelColor : DEFAULT_LABEL_COLOR,
          labelFontSize: clampLabelFontSize(state.labelFontSize),
          labelDistance: clampLabelDistance(state.labelDistance),
          nodeSize: clampNodeSize(state.nodeSize),
          themeWindow: isHexColor(state.themeWindow) ? state.themeWindow : DEFAULT_THEME.window,
          themePanel: isHexColor(state.themePanel) ? state.themePanel : DEFAULT_THEME.panel,
          themeAccent: isHexColor(state.themeAccent) ? state.themeAccent : DEFAULT_THEME.accent,
          spinSpeed: clampSpinSpeed(state.spinSpeed),
          nodeSpinSpeed: clampSpinSpeed(state.nodeSpinSpeed),
          cameraView: assembled.cameraView ? clampCameraView(assembled.cameraView) : null,
          activeRegion: clampRegion(assembled.activeRegion),
          regionCount: clampRegionCount(assembled.regionCount),
          animationStops: clampAnimationStops(state.animationStops),
          animationLoop: state.animationLoop,
          animationSpin: state.animationSpin,
          animationDuration: clampAnimationDuration(state.animationDuration),
          animationPlaying: false,
          editMode: state.editMode,
          editorWidth: clampEditorWidth(state.editorWidth),
          toolbarVisible: state.toolbarVisible,
          trafficMode: state.trafficMode,
          viewMode: state.viewMode,
          exportQuality: state.exportQuality,
          recordDuration: state.recordDuration,
          alertActive: state.alertActive,
          alertSourceId: parentFlowState(state).alertSourceId,
          alertTargetId: parentFlowState(state).alertTargetId,
          autoRotate: state.autoRotate,
          nodeSpin: state.nodeSpin,
          snapToGrid: state.snapToGrid,
          spacingGuides: state.spacingGuides,
          lockZAxis: state.lockZAxis,
          selectedSignal: state.selectedSignal,
          interruptedEdgeIds: pruneInterruptedEdgeIds(parentFlowState(state).interruptedEdgeIds, assembled.edges),
          interruptEdgeId: resolveInterruptEdgeId(assembled.edges, parentFlowState(state).interruptEdgeId),
          failedNodeIds: pruneFailedNodeIds(parentFlowState(state).failedNodeIds, assembled.nodes),
          failNodeId: resolveFailNodeId(assembled.nodes, parentFlowState(state).failNodeId),
          randomInterrupts: state.randomInterrupts,
          randomNodeFailures: state.randomNodeFailures,
          failureIntervalMin: state.failureIntervalMin,
          failureIntervalMax: state.failureIntervalMax,
          incidentSteps: state.incidentSteps,
        }))
      },
      merge: (persisted, current) => {
        if (
          typeof persisted !== 'object' ||
          persisted === null ||
          !isPipelineSnapshot({
            nodes: 'nodes' in persisted ? persisted.nodes : undefined,
            edges: 'edges' in persisted ? persisted.edges : undefined,
          })
        ) {
          return current
        }
        const regionCount =
          'regionCount' in persisted && typeof (persisted as { regionCount?: unknown }).regionCount === 'number'
            ? clampRegionCount((persisted as { regionCount: number }).regionCount)
            : DEFAULT_REGION_COUNT
        setRegionLayout(regionCount)
        const topology = persistedTopology(persisted)
        if (!topology) return current
        const presetId = readPresetId(persisted) ?? current.presetId
        const savedPipelineId = readOptionalString(persisted, 'savedPipelineId')
        const savedPipelineName = readOptionalString(persisted, 'savedPipelineName')
        const backgroundColor = readBackgroundColor(persisted) ?? current.backgroundColor
        const floorColor = readFloorColor(persisted) ?? derivedFloorHex(backgroundColor)
        const labelColor = readLabelColor(persisted) ?? current.labelColor
        const labelFontSize = readLabelFontSize(persisted) ?? current.labelFontSize
        const labelDistance =
          typeof persisted === 'object' &&
          persisted !== null &&
          'labelDistance' in persisted &&
          typeof (persisted as { labelDistance?: unknown }).labelDistance === 'number'
            ? clampLabelDistance((persisted as { labelDistance: number }).labelDistance)
            : current.labelDistance
        const nodeSize =
          typeof persisted === 'object' &&
          persisted !== null &&
          'nodeSize' in persisted &&
          typeof (persisted as { nodeSize?: unknown }).nodeSize === 'number'
            ? clampNodeSize((persisted as { nodeSize: number }).nodeSize)
            : current.nodeSize
        const themeWindow = readThemeColor(persisted, 'themeWindow') ?? current.themeWindow
        const themePanel = readThemeColor(persisted, 'themePanel') ?? current.themePanel
        const themeAccent = readThemeColor(persisted, 'themeAccent') ?? current.themeAccent
        const spinSpeed = readSpinSpeed(persisted) ?? current.spinSpeed
        const nodeSpinSpeed = readNodeSpinSpeed(persisted) ?? spinSpeed
        const cameraView = readCameraView(persisted)
        const activeRegion =
          typeof persisted === 'object' &&
          persisted !== null &&
          'activeRegion' in persisted &&
          typeof (persisted as { activeRegion?: unknown }).activeRegion === 'number'
            ? clampRegion((persisted as { activeRegion: number }).activeRegion)
            : cameraView
              ? regionAt(cameraView.targetX ?? 0, cameraView.targetZ ?? 0)
              : current.activeRegion
        const editMode = readBoolean(persisted, 'editMode') ?? current.editMode
        const editorWidth = readEditorWidth(persisted) ?? current.editorWidth
        const toolbarVisible = readBoolean(persisted, 'toolbarVisible') ?? current.toolbarVisible
        const trafficMode = readTrafficMode(persisted) ?? current.trafficMode
        const viewMode = readViewMode(persisted) ?? current.viewMode
        const exportQuality =
          typeof persisted === 'object' &&
          persisted !== null &&
          'exportQuality' in persisted &&
          isExportQuality((persisted as { exportQuality?: unknown }).exportQuality)
            ? (persisted as { exportQuality: ExportQuality }).exportQuality
            : current.exportQuality
        const recordDuration =
          typeof persisted === 'object' &&
          persisted !== null &&
          'recordDuration' in persisted &&
          isRecordDuration((persisted as { recordDuration?: unknown }).recordDuration)
            ? (persisted as { recordDuration: RecordDuration }).recordDuration
            : current.recordDuration
        const animationStops =
          typeof persisted === 'object' && persisted !== null && 'animationStops' in persisted
            ? clampAnimationStops((persisted as { animationStops?: unknown }).animationStops)
            : clampAnimationStops(current.animationStops)
        const animationLoop =
          typeof persisted === 'object' &&
          persisted !== null &&
          'animationLoop' in persisted &&
          typeof (persisted as { animationLoop?: unknown }).animationLoop === 'boolean'
            ? (persisted as { animationLoop: boolean }).animationLoop
            : current.animationLoop
        const animationSpin =
          typeof persisted === 'object' &&
          persisted !== null &&
          'animationSpin' in persisted &&
          typeof (persisted as { animationSpin?: unknown }).animationSpin === 'boolean'
            ? (persisted as { animationSpin: boolean }).animationSpin
            : true
        const animationDuration =
          typeof persisted === 'object' && persisted !== null && 'animationDuration' in persisted
            ? clampAnimationDuration((persisted as { animationDuration?: unknown }).animationDuration)
            : current.animationDuration
        const alertActive = readBoolean(persisted, 'alertActive') ?? current.alertActive
        const persistedSource =
          typeof persisted === 'object' && persisted !== null && 'alertSourceId' in persisted
            ? (persisted as { alertSourceId?: unknown }).alertSourceId
            : undefined
        const persistedTarget =
          typeof persisted === 'object' && persisted !== null && 'alertTargetId' in persisted
            ? (persisted as { alertTargetId?: unknown }).alertTargetId
            : undefined
        const alertEndpoints = resolveAlertEndpoints(
          topology.nodes,
          typeof persistedSource === 'string' || persistedSource === null ? persistedSource : current.alertSourceId,
          typeof persistedTarget === 'string' || persistedTarget === null ? persistedTarget : current.alertTargetId,
        )
        const autoRotate = readBoolean(persisted, 'autoRotate') ?? current.autoRotate
        const nodeSpin = readBoolean(persisted, 'nodeSpin') ?? current.nodeSpin
        const snapToGrid = readBoolean(persisted, 'snapToGrid') ?? current.snapToGrid
        const spacingGuides = readBoolean(persisted, 'spacingGuides') ?? current.spacingGuides
        const lockZAxis = readBoolean(persisted, 'lockZAxis') ?? current.lockZAxis
        const selectedSignal = readSelectedSignal(persisted)
        const signalStillPresent =
          selectedSignal && topology.edges.some((edge) => edge.signalTag === selectedSignal)
        const interruptedEdgeIds = pruneInterruptedEdgeIds(
          typeof persisted === 'object' &&
            persisted !== null &&
            'interruptedEdgeIds' in persisted &&
            Array.isArray((persisted as { interruptedEdgeIds?: unknown }).interruptedEdgeIds)
            ? ((persisted as { interruptedEdgeIds: unknown[] }).interruptedEdgeIds.filter(
                (id): id is string => typeof id === 'string',
              ))
            : current.interruptedEdgeIds,
          topology.edges,
        )
        const interruptEdgeId = resolveInterruptEdgeId(
          topology.edges,
          typeof persisted === 'object' && persisted !== null && 'interruptEdgeId' in persisted
            ? typeof (persisted as { interruptEdgeId?: unknown }).interruptEdgeId === 'string' ||
              (persisted as { interruptEdgeId?: unknown }).interruptEdgeId === null
              ? ((persisted as { interruptEdgeId: string | null }).interruptEdgeId)
              : current.interruptEdgeId
            : current.interruptEdgeId,
        )
        const parentNodes = normalizeNodes(
          topology.nodes.map((node) => ({
            ...node,
            position: clampNodePosition(node.position, nodeSize),
          })),
        )
        const parentEdges = normalizeEdges(topology.edges)
        const parentGroupLabels = topology.groupLabels ?? []
        const parentIds = new Set(parentNodes.map((node) => node.id))
        const detailViews =
          typeof persisted === 'object' &&
          persisted !== null &&
          'detailViews' in persisted &&
          isDetailViews((persisted as { detailViews?: unknown }).detailViews, parentIds)
            ? pruneDetailViews((persisted as { detailViews: Record<string, DetailCanvas> }).detailViews, parentNodes)
            : {}
        const requestedDetailId =
          typeof persisted === 'object' &&
          persisted !== null &&
          'detailNodeId' in persisted &&
          typeof (persisted as { detailNodeId?: unknown }).detailNodeId === 'string'
            ? (persisted as { detailNodeId: string }).detailNodeId
            : null
        const detailHost = requestedDetailId
          ? parentNodes.find((node) => node.id === requestedDetailId && node.hasDetailView)
          : undefined
        const detailCanvas = detailHost ? (detailViews[detailHost.id] ?? emptyDetailCanvas()) : null
        const liveNodes = detailHost && detailCanvas ? stripInnerDetailFlags(detailCanvas.nodes) : parentNodes
        const liveEdges = detailHost && detailCanvas ? detailCanvas.edges : parentEdges
        if (detailHost && detailCanvas) setRegionLayout(1)
        const detailCamera =
          detailHost && detailCanvas
            ? detailCanvas.cameraView
              ? clampCameraView(detailCanvas.cameraView)
              : cameraForRegion(cameraView, 1)
            : cameraView
        return {
          ...current,
          nodes: detailHost && detailCanvas
            ? normalizeNodes(
                stripInnerDetailFlags(detailCanvas.nodes).map((node) => ({
                  ...node,
                  position: clampNodePosition(node.position, nodeSize),
                })),
              )
            : parentNodes,
          edges: detailHost && detailCanvas ? normalizeEdges(detailCanvas.edges) : parentEdges,
          groupLabels: detailHost && detailCanvas ? structuredClone(detailCanvas.groupLabels ?? []) : parentGroupLabels,
          detailViews: detailHost
            ? { ...detailViews, [detailHost.id]: detailCanvas ?? emptyDetailCanvas() }
            : detailViews,
          detailNodeId: detailHost ? detailHost.id : null,
          detailTransition: null,
          parentNodes: detailHost ? structuredClone(parentNodes) : [],
          parentEdges: detailHost ? structuredClone(parentEdges) : [],
          parentGroupLabels: detailHost ? structuredClone(parentGroupLabels) : [],
          parentRegionCount: detailHost ? regionCount : DEFAULT_REGION_COUNT,
          parentActiveRegion: detailHost ? activeRegion : DEFAULT_REGION,
          parentCameraView: detailHost ? cameraView : null,
          parentAlertSourceId: detailHost ? alertEndpoints.sourceId : null,
          parentAlertTargetId: detailHost ? alertEndpoints.targetId : null,
          parentInterruptedEdgeIds: detailHost ? [...interruptedEdgeIds] : [],
          parentInterruptEdgeId: detailHost ? interruptEdgeId : null,
          parentFailedNodeIds: detailHost
            ? pruneFailedNodeIds(
                typeof persisted === 'object' &&
                  persisted !== null &&
                  'failedNodeIds' in persisted &&
                  Array.isArray((persisted as { failedNodeIds?: unknown }).failedNodeIds)
                  ? ((persisted as { failedNodeIds: unknown[] }).failedNodeIds.filter(
                      (id): id is string => typeof id === 'string',
                    ))
                  : current.failedNodeIds,
                parentNodes,
              )
            : [],
          parentFailNodeId: detailHost
            ? resolveFailNodeId(
                parentNodes,
                typeof persisted === 'object' && persisted !== null && 'failNodeId' in persisted
                  ? typeof (persisted as { failNodeId?: unknown }).failNodeId === 'string' ||
                    (persisted as { failNodeId?: unknown }).failNodeId === null
                    ? ((persisted as { failNodeId: string | null }).failNodeId)
                    : current.failNodeId
                  : current.failNodeId,
              )
            : null,
          presetId,
          savedPipelineId: savedPipelineId === undefined ? current.savedPipelineId : savedPipelineId,
          savedPipelineName: savedPipelineName === undefined ? current.savedPipelineName : savedPipelineName,
          backgroundColor,
          floorColor,
          labelColor,
          labelFontSize,
          labelDistance,
          nodeSize,
          themeWindow,
          themePanel,
          themeAccent,
          spinSpeed,
          nodeSpinSpeed,
          cameraView: detailCamera,
          activeRegion: detailHost ? 1 : activeRegion,
          regionCount: detailHost ? 1 : regionCount,
          animationStops,
          animationLoop,
          animationSpin,
          animationDuration,
          animationPlaying: false,
          animationPlaybackLoop: false,
          animationPlaybackStops: null,
          animationPlaybackDuration: null,
          liveViewOrigin: liveOriginFor(detailCamera, detailHost ? 1 : activeRegion),
          editMode,
          editorWidth,
          toolbarVisible,
          trafficMode,
          viewMode,
          exportQuality,
          recordDuration,
          alertActive,
          ...(() => {
            const endpoints = resolveAlertEndpoints(
              liveNodes,
              detailHost ? null : alertEndpoints.sourceId,
              detailHost ? null : alertEndpoints.targetId,
            )
            return { alertSourceId: endpoints.sourceId, alertTargetId: endpoints.targetId }
          })(),
          autoRotate,
          nodeSpin,
          snapToGrid,
          spacingGuides,
          lockZAxis,
          selectedSignal:
            selectedSignal === undefined ? current.selectedSignal : signalStillPresent ? selectedSignal : null,
          interruptedEdgeIds: pruneInterruptedEdgeIds(interruptedEdgeIds, liveEdges),
          interruptEdgeId: resolveInterruptEdgeId(liveEdges, interruptEdgeId),
          failedNodeIds: pruneFailedNodeIds(
            typeof persisted === 'object' &&
              persisted !== null &&
              'failedNodeIds' in persisted &&
              Array.isArray((persisted as { failedNodeIds?: unknown }).failedNodeIds)
              ? ((persisted as { failedNodeIds: unknown[] }).failedNodeIds.filter(
                  (id): id is string => typeof id === 'string',
                ))
              : current.failedNodeIds,
            liveNodes,
          ),
          failNodeId: resolveFailNodeId(
            liveNodes,
            typeof persisted === 'object' && persisted !== null && 'failNodeId' in persisted
              ? typeof (persisted as { failNodeId?: unknown }).failNodeId === 'string' ||
                (persisted as { failNodeId?: unknown }).failNodeId === null
                ? ((persisted as { failNodeId: string | null }).failNodeId)
                : current.failNodeId
              : current.failNodeId,
          ),
          randomInterrupts:
            readBoolean(persisted, 'randomInterrupts') ??
            readBoolean(persisted, 'randomFailures') ??
            current.randomInterrupts,
          randomNodeFailures: readBoolean(persisted, 'randomNodeFailures') ?? current.randomNodeFailures,
          incidentSteps: normalizeIncidentSteps(
            typeof persisted === 'object' && persisted !== null && 'incidentSteps' in persisted
              ? ((persisted as { incidentSteps?: IncidentStep[] }).incidentSteps ?? current.incidentSteps)
              : current.incidentSteps,
          ),
          ...normalizeFailureIntervalRange(
            typeof persisted === 'object' &&
              persisted !== null &&
              'failureIntervalMin' in persisted &&
              typeof (persisted as { failureIntervalMin?: unknown }).failureIntervalMin === 'number'
              ? (persisted as { failureIntervalMin: number }).failureIntervalMin
              : current.failureIntervalMin,
            typeof persisted === 'object' &&
              persisted !== null &&
              'failureIntervalMax' in persisted &&
              typeof (persisted as { failureIntervalMax?: unknown }).failureIntervalMax === 'number'
              ? (persisted as { failureIntervalMax: number }).failureIntervalMax
              : current.failureIntervalMax,
          ),
        }
      },
    },
  ),
)
