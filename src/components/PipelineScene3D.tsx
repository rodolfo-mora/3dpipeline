import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import * as THREE from 'three'
import {
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_FLOOR_COLOR,
  DEFAULT_LABEL_COLOR,
  DEFAULT_LABEL_DISTANCE,
  DEFAULT_LABEL_FONT_SIZE,
  DEFAULT_NODE_SIZE,
  clampLabelDistance,
  clampLabelFontSize,
  clampNodeSize,
  FOG_DENSITY,
  GRID_Y,
  DEFAULT_SPIN_SPEED,
  HIGH_LOAD_MULTIPLIER,
  HIGH_LOAD_PACKET_COPIES,
  LABEL_Y_OFFSET,
  MAX_CAMERA_PHI,
  MIN_CAMERA_PHI,
  MIN_LABEL_FONT_SIZE,
  MAX_CAMERA_RADIUS,
  MIN_CAMERA_RADIUS,
  clampCameraView,
  clampLabelPosition,
  clampNodePosition,
  snapNodeToGrid,
  defaultCameraView,
  clampRegion,
  clampWorldCoord,
  regionAt,
  regionCenter,
  regionDividerOffsets,
  regionIds,
  setRegionLayout,
  worldLimit,
} from '../lib/constants'
import { bindCanvasMoveKeys, floorMoveFromOrbit } from '../lib/canvasMove'
import { nodeIconImage } from '../lib/nodeIcons'
import { sampleActiveAnimation } from '../lib/regionAnimation'
import {
  DETAIL_SWAP_AT,
  detailTransitionProgress,
  easeInOut,
  lerp,
} from '../lib/detailTransition'
import {
  curveOffsetFromMidpoint,
  edgeCurveGeometry,
  sampleEdgeCurve,
  settleEdgeEnd,
  type EdgeHandle,
} from '../lib/edgeGeometry'
import { resolveVectorDrawEnd, type VectorDrawEnd } from '../lib/vectorDraw'
import {
  resolveNodeSpacing,
  spacingMarkTicks,
  type SpacingSegment,
} from '../lib/spacingGuides'
import { alertRouteEdge, nodeShowsAlert } from '../lib/alerts'
import { edgeCarriesPackets, edgeFlowOpacity, edgeUsesBrokenDash } from '../lib/failover'
import {
  FAILED_NODE_COLOR,
  FAILED_NODE_OPACITY,
  STANDBY_NODE_OPACITY,
  nodeIsFailed,
  nodeIsStandbyFailover,
} from '../lib/nodeFailover'
import { edgeLineWidth, edgePacketShape, edgePacketSize } from '../lib/links'
import { paintSceneWithLabels } from '../lib/overlayCapture'
import {
  exportCanvasPng,
  livePixelRatio,
  recordCanvasGif,
  recordCanvasVideo,
  recordPixelRatio,
  throwIfRecordingAborted,
} from '../lib/sceneRecord'
import {
  applyNodeShader,
  clearGroup,
  createContactShadowTexture,
  createDottedLink,
  createNodeGeometry,
  createPacketGeometry,
  createSceneEnvironment,
  contrastingLineColor,
  derivedFloorHex,
  hexColor,
  setNodeShaderTime,
} from '../lib/threeScene'
import { isHexColor } from '../lib/validation'
import { canOpenDetailView } from '../lib/detailViews'
import { attachDetailViewMarkHint, paintDetailViewMark } from '../lib/detailViewMark'
import { usePipelineStore } from '../store/usePipelineStore'
import {
  DEFAULT_RESPONSE_COLOR,
  type EdgeConfig,
  type ExportFormat,
  type ExportQuality,
  type NodeConfig,
  type PacketShape,
  type Vec3,
} from '../types/pipeline'

function sceneBackgroundColor(value: string): string {
  return isHexColor(value) ? value : DEFAULT_BACKGROUND_COLOR
}

function sceneFloorColor(value: string, background: string): string {
  return isHexColor(value) ? value : derivedFloorHex(background) || DEFAULT_FLOOR_COLOR
}

export interface PipelineSceneHandle {
  recordScene: (
    quality: ExportQuality,
    duration: number,
    signal?: AbortSignal,
    format?: ExportFormat,
    animation?: boolean,
  ) => Promise<string>
  exportImage: (quality: ExportQuality) => Promise<string>
  fitAll: () => void
  zoomToSelection: () => void
}

interface PacketRuntime {
  mesh: THREE.Mesh
  curve: THREE.QuadraticBezierCurve3
  speed: number
  t: number
  reverse: boolean
  edgeId: string
  signalTag: string
  shape: PacketShape
}

interface NodeRuntime {
  id: string
  group: THREE.Group
  visual: THREE.Group
  body: THREE.Mesh
  wire: THREE.Mesh
  contactShadow: THREE.Mesh
  pulseRing?: THREE.Mesh
  alertRing?: THREE.Mesh
  icon?: THREE.Sprite
  detailMark?: THREE.Sprite
  baseEmissive: number
}

interface EdgeRuntime {
  id: string
  mesh: THREE.Mesh
  source: string
  target: string
  signalTag: string
  baseOpacity: number
}

interface OrbitState {
  theta: number
  phi: number
  radius: number
  targetX: number
  targetZ: number
  dragging: boolean
  moved: boolean
  lastX: number
  lastY: number
  pinchDistance: number | null
}

interface MarqueeState {
  startX: number
  startY: number
  currentX: number
  currentY: number
  additive: boolean
  moved: boolean
}

interface NodeDragState {
  ids: string[]
  anchorId: string
  origins: Record<string, Vec3>
  plane: THREE.Plane
  offset: THREE.Vector3
  moved: boolean
  historyRecorded: boolean
  additive: boolean
}

interface LabelDragState {
  id: string
  plane: THREE.Plane
  offset: THREE.Vector3
  moved: boolean
  historyRecorded: boolean
}

interface EdgeDragState {
  id: string
  handle: EdgeHandle
  plane: THREE.Plane
  offset: THREE.Vector3
  origin: EdgeConfig
  moved: boolean
  historyRecorded: boolean
}

function applyCamera(camera: THREE.PerspectiveCamera, orbit: OrbitState): void {
  const { theta, phi, radius, targetX, targetZ } = orbit
  camera.position.set(
    targetX + radius * Math.sin(phi) * Math.sin(theta),
    radius * Math.cos(phi),
    targetZ + radius * Math.sin(phi) * Math.cos(theta),
  )
  camera.lookAt(targetX, -0.38, targetZ + 0.15)
}

function createRegionGuides(): THREE.LineSegments {
  const outer = worldLimit()
  const y = GRID_Y + 0.01
  const points: number[] = []
  const addLine = (x1: number, z1: number, x2: number, z2: number) => {
    points.push(x1, y, z1, x2, y, z2)
  }
  for (const edge of regionDividerOffsets()) {
    addLine(edge, -outer, edge, outer)
    addLine(-outer, edge, outer, edge)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  const material = new THREE.LineBasicMaterial({
    color: 0x69bfe0,
    transparent: true,
    opacity: 0.28,
  })
  return new THREE.LineSegments(geometry, material)
}

const REGION_CENTER_ARM = 1.8

const SPACING_GUIDE_Y = GRID_Y + 0.045

function createSpacingGuideLines(segments: SpacingSegment[]): THREE.LineSegments {
  const points: number[] = []
  const add = (segment: SpacingSegment) => {
    points.push(segment.x1, SPACING_GUIDE_Y, segment.z1, segment.x2, SPACING_GUIDE_Y, segment.z2)
  }
  for (const segment of segments) {
    add(segment)
    for (const tick of spacingMarkTicks(segment)) add(tick)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  const material = new THREE.LineBasicMaterial({
    color: 0xff5ec8,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
  })
  const lines = new THREE.LineSegments(geometry, material)
  lines.renderOrder = 4
  lines.frustumCulled = false
  return lines
}

function createRegionCenterMarks(floor: string): THREE.LineSegments {
  const y = GRID_Y + 0.02
  const points: number[] = []
  for (const region of regionIds()) {
    const center = regionCenter(region)
    points.push(center.x - REGION_CENTER_ARM, y, center.z, center.x + REGION_CENTER_ARM, y, center.z)
    points.push(center.x, y, center.z - REGION_CENTER_ARM, center.x, y, center.z + REGION_CENTER_ARM)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  const material = new THREE.LineBasicMaterial({
    color: contrastingLineColor(floor),
    transparent: true,
    opacity: 0.92,
  })
  return new THREE.LineSegments(geometry, material)
}

export const PipelineScene3D = forwardRef<PipelineSceneHandle>(function PipelineScene3D(_, ref) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const marqueeRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const paintRecordFrameRef = useRef<(() => void) | null>(null)
  const recordCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const recordSceneRef = useRef<
    | ((
        quality: ExportQuality,
        duration: number,
        signal?: AbortSignal,
        format?: ExportFormat,
        animation?: boolean,
      ) => Promise<string>)
    | null
  >(null)
  const exportImageRef = useRef<((quality: ExportQuality) => Promise<string>) | null>(null)
  const fitAllRef = useRef<(() => void) | null>(null)
  const zoomToSelectionRef = useRef<(() => void) | null>(null)
  const nodes = usePipelineStore((state) => state.nodes)
  const edges = usePipelineStore((state) => state.edges)
  const interruptedEdgeIds = usePipelineStore((state) => state.interruptedEdgeIds)
  const failedNodeIds = usePipelineStore((state) => state.failedNodeIds)
  const groupLabels = usePipelineStore((state) => state.groupLabels)
  const selectedNodeIds = usePipelineStore((state) => state.selectedNodeIds)
  const selectedEdgeId = usePipelineStore((state) => state.selectedEdgeId)
  const selectedSignal = usePipelineStore((state) => state.selectedSignal)
  const trafficMode = usePipelineStore((state) => state.trafficMode)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const alertSourceId = usePipelineStore((state) => state.alertSourceId)
  const alertTargetId = usePipelineStore((state) => state.alertTargetId)
  const autoRotate = usePipelineStore((state) => state.autoRotate)
  const nodeSpin = usePipelineStore((state) => state.nodeSpin)
  const spinSpeed = usePipelineStore((state) => state.spinSpeed)
  const nodeSpinSpeed = usePipelineStore((state) => state.nodeSpinSpeed)
  const backgroundColor = usePipelineStore((state) => state.backgroundColor)
  const floorColor = usePipelineStore((state) => state.floorColor)
  const labelColor = usePipelineStore((state) => state.labelColor)
  const labelFontSize = usePipelineStore((state) => state.labelFontSize)
  const nodeSize = usePipelineStore((state) => state.nodeSize)
  const labelDistance = usePipelineStore((state) => state.labelDistance)
  const nodeVisualKey = nodeVisualSignature(nodes)
  const resolvedLabelSize = clampLabelFontSize(
    Number.isFinite(labelFontSize) ? labelFontSize : DEFAULT_LABEL_FONT_SIZE,
  )
  const subtitleFontSize = Math.max(MIN_LABEL_FONT_SIZE - 1, resolvedLabelSize - 1)
  const cameraSyncId = usePipelineStore((state) => state.cameraSyncId)
  const selectNode = usePipelineStore((state) => state.selectNode)
  const selectNodes = usePipelineStore((state) => state.selectNodes)
  const toggleNodeSelection = usePipelineStore((state) => state.toggleNodeSelection)
  const setEditMode = usePipelineStore((state) => state.setEditMode)
  const moveNodes = usePipelineStore((state) => state.moveNodes)
  const moveGroupLabel = usePipelineStore((state) => state.moveGroupLabel)
  const checkpointHistory = usePipelineStore((state) => state.checkpointHistory)
  const setCameraView = usePipelineStore((state) => state.setCameraView)

  const nodesRef = useRef(nodes)
  const edgesRef = useRef(edges)
  const groupLabelsRef = useRef(groupLabels)
  const selectedNodeIdsRef = useRef(selectedNodeIds ?? [])
  const selectedEdgeIdRef = useRef(selectedEdgeId)
  const selectedSignalRef = useRef(selectedSignal)
  const trafficModeRef = useRef(trafficMode)
  const alertActiveRef = useRef(alertActive)
  const alertSourceRef = useRef(alertSourceId)
  const alertTargetRef = useRef(alertTargetId)
  const failedNodeIdsRef = useRef(failedNodeIds)
  const autoRotateRef = useRef(autoRotate)
  const nodeSpinRef = useRef(nodeSpin)
  const spinSpeedRef = useRef(spinSpeed)
  const nodeSpinSpeedRef = useRef(nodeSpinSpeed)
  const backgroundColorRef = useRef(backgroundColor)
  const floorColorRef = useRef(floorColor)
  const nodeSizeRef = useRef(clampNodeSize(nodeSize ?? DEFAULT_NODE_SIZE))
  const labelDistanceRef = useRef(clampLabelDistance(labelDistance ?? DEFAULT_LABEL_DISTANCE))
  const selectNodeRef = useRef(selectNode)
  const selectNodesRef = useRef(selectNodes)
  const toggleNodeSelectionRef = useRef(toggleNodeSelection)
  const setEditModeRef = useRef(setEditMode)
  const moveNodesRef = useRef(moveNodes)
  const moveGroupLabelRef = useRef(moveGroupLabel)
  const checkpointHistoryRef = useRef(checkpointHistory)
  const setCameraViewRef = useRef(setCameraView)
  const draggingNodeRef = useRef(false)
  const draggingLabelRef = useRef(false)
  const draggingEdgeRef = useRef(false)

  const rebuildRef = useRef<(() => void) | null>(null)
  const applyNodeSizeRef = useRef<(() => void) | null>(null)
  const rebuildEdgesRef = useRef<(() => void) | null>(null)
  const applyBackgroundRef = useRef<((walls: string, floor: string) => void) | null>(null)
  const applyStoredCameraRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!draggingNodeRef.current) {
      nodesRef.current = nodes
    }
    if (!draggingEdgeRef.current) {
      edgesRef.current = edges
    }
    if (!draggingLabelRef.current) {
      groupLabelsRef.current = groupLabels
    }
    selectedNodeIdsRef.current = selectedNodeIds ?? []
    selectedEdgeIdRef.current = selectedEdgeId
    selectedSignalRef.current = selectedSignal
    trafficModeRef.current = trafficMode
    alertActiveRef.current = alertActive
    alertSourceRef.current = alertSourceId
    alertTargetRef.current = alertTargetId
    failedNodeIdsRef.current = failedNodeIds
    autoRotateRef.current = autoRotate
    nodeSpinRef.current = nodeSpin
    spinSpeedRef.current = spinSpeed
    nodeSpinSpeedRef.current = nodeSpinSpeed
    backgroundColorRef.current = backgroundColor
    floorColorRef.current = floorColor
    nodeSizeRef.current = clampNodeSize(nodeSize ?? DEFAULT_NODE_SIZE)
    labelDistanceRef.current = clampLabelDistance(labelDistance ?? DEFAULT_LABEL_DISTANCE)
    selectNodeRef.current = selectNode
    selectNodesRef.current = selectNodes
    toggleNodeSelectionRef.current = toggleNodeSelection
    setEditModeRef.current = setEditMode
    moveNodesRef.current = moveNodes
    moveGroupLabelRef.current = moveGroupLabel
    checkpointHistoryRef.current = checkpointHistory
    setCameraViewRef.current = setCameraView
  }, [
    nodes,
    edges,
    groupLabels,
    selectedNodeIds,
    selectedEdgeId,
    selectedSignal,
    trafficMode,
    alertActive,
    alertSourceId,
    alertTargetId,
    failedNodeIds,
    autoRotate,
    nodeSpin,
    spinSpeed,
    nodeSpinSpeed,
    backgroundColor,
    floorColor,
    nodeSize,
    labelDistance,
    selectNode,
    selectNodes,
    toggleNodeSelection,
    setEditMode,
    moveNodes,
    moveGroupLabel,
    checkpointHistory,
    setCameraView,
  ])

  useImperativeHandle(ref, () => ({
    recordScene: (quality, duration, signal, format, animation) => {
      const record = recordSceneRef.current
      if (!record) return Promise.reject(new Error('3D canvas is not ready.'))
      return record(quality, duration, signal, format, animation)
    },
    exportImage: (quality) => {
      const exportImage = exportImageRef.current
      if (!exportImage) return Promise.reject(new Error('3D canvas is not ready.'))
      return exportImage(quality)
    },
    fitAll: () => fitAllRef.current?.(),
    zoomToSelection: () => zoomToSelectionRef.current?.(),
  }))

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    const overlay = overlayRef.current
    if (!container || !canvas || !overlay) return

    const scene = new THREE.Scene()
    const initialBackground = sceneBackgroundColor(backgroundColorRef.current)
    const initialFloor = sceneFloorColor(floorColorRef.current, initialBackground)
    scene.background = new THREE.Color(initialBackground)
    scene.fog = new THREE.FogExp2(initialBackground, FOG_DENSITY)

    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 220)
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(livePixelRatio())
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    rendererRef.current = renderer

    const environmentMap = createSceneEnvironment(renderer)
    const contactShadowMap = createContactShadowTexture()
    scene.environment = environmentMap
    scene.environmentIntensity = 0.42

    const hemisphere = new THREE.HemisphereLight(0xd7ece8, 0x1a282a, 0.58)
    const key = new THREE.DirectionalLight(0xfff4e6, 1.42)
    key.position.set(6.5, 15, 8.5)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.camera.near = 1
    key.shadow.camera.far = 72
    key.shadow.camera.left = -24
    key.shadow.camera.right = 24
    key.shadow.camera.top = 24
    key.shadow.camera.bottom = -24
    key.shadow.bias = -0.00028
    key.shadow.normalBias = 0.022
    key.shadow.radius = 3.2
    key.shadow.intensity = 0.72
    key.shadow.camera.updateProjectionMatrix()
    const fill = new THREE.DirectionalLight(0x8eb8be, 0.38)
    fill.position.set(-8, 6.5, -3)
    const rim = new THREE.DirectionalLight(0xc9ddd8, 0.26)
    rim.position.set(-1.5, 5, -12)
    const point = new THREE.PointLight(0x8fb8b4, 0.34, 36)
    point.position.set(0, 8, 4)
    scene.add(hemisphere, key, fill, rim, point)

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({
        color: initialFloor,
        roughness: 0.84,
        metalness: 0.1,
      }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = GRID_Y - 0.02
    floor.receiveShadow = true
    scene.add(floor)

    const grid = new THREE.GridHelper(200, 200, 0x3d5c60, 0x2a4548)
    grid.position.y = GRID_Y
    const gridMaterial = grid.material
    if (Array.isArray(gridMaterial)) {
      gridMaterial.forEach((entry) => {
        entry.transparent = true
        entry.opacity = 0.78
      })
    } else {
      gridMaterial.transparent = true
      gridMaterial.opacity = 0.78
    }
    scene.add(grid)
    setRegionLayout(usePipelineStore.getState().regionCount)
    let regionGuides = createRegionGuides()
    scene.add(regionGuides)
    let regionCenterMarks = createRegionCenterMarks(initialFloor)
    scene.add(regionCenterMarks)
    scene.add(key.target)

    const nodesGroup = new THREE.Group()
    const edgesGroup = new THREE.Group()
    const packetsGroup = new THREE.Group()
    const spacingGuides = new THREE.Group()
    const edgeHandles = new THREE.Group()
    scene.add(nodesGroup, edgesGroup, packetsGroup, spacingGuides, edgeHandles)

    const nodeRuntimes: NodeRuntime[] = []
    const edgeRuntimes: EdgeRuntime[] = []
    const packetRuntimes: PacketRuntime[] = []

    const fallbackCamera = defaultCameraView(container.clientWidth)
    const storedCamera = usePipelineStore.getState().cameraView
    const initialCamera = storedCamera ? clampCameraView(storedCamera) : fallbackCamera
    const initialCenter = regionCenter(usePipelineStore.getState().activeRegion)
    const orbit: OrbitState = {
      theta: initialCamera.theta,
      phi: initialCamera.phi,
      radius: initialCamera.radius,
      targetX: initialCenter.x,
      targetZ: initialCenter.z,
      dragging: false,
      moved: false,
      lastX: 0,
      lastY: 0,
      pinchDistance: null,
    }
    let nodeDrag: NodeDragState | null = null
    let labelDrag: LabelDragState | null = null
    let edgeDrag: EdgeDragState | null = null
    let marquee: MarqueeState | null = null
    let vectorDraft: {
      start: VectorDrawEnd
      current: VectorDrawEnd
      startX: number
      startY: number
      dragging: boolean
    } | null = null
    let selectionLocked = false
    let skipDrawPointerUp = false
    const vectorPreviewGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ])
    const vectorPreview = new THREE.Line(
      vectorPreviewGeometry,
      new THREE.LineDashedMaterial({ color: 0x69bfe0, dashSize: 0.28, gapSize: 0.16 }),
    )
    vectorPreview.visible = false
    scene.add(vectorPreview)

    const hideMarquee = () => {
      const box = marqueeRef.current
      if (!box) return
      box.style.display = 'none'
    }

    const drawMarquee = (state: MarqueeState) => {
      const box = marqueeRef.current
      if (!box) return
      const bounds = container.getBoundingClientRect()
      const left = Math.min(state.startX, state.currentX) - bounds.left
      const top = Math.min(state.startY, state.currentY) - bounds.top
      box.style.display = 'block'
      box.style.left = `${left}px`
      box.style.top = `${top}px`
      box.style.width = `${Math.abs(state.currentX - state.startX)}px`
      box.style.height = `${Math.abs(state.currentY - state.startY)}px`
    }

    const nodesInMarquee = (state: MarqueeState) => {
      const left = Math.min(state.startX, state.currentX)
      const right = Math.max(state.startX, state.currentX)
      const top = Math.min(state.startY, state.currentY)
      const bottom = Math.max(state.startY, state.currentY)
      const rect = canvas.getBoundingClientRect()
      return nodesRef.current.flatMap((node) => {
        projected.set(node.position[0], node.position[1], node.position[2])
        projected.project(camera)
        if (projected.z > 1) return []
        const x = rect.left + (projected.x * 0.5 + 0.5) * rect.width
        const y = rect.top + (-projected.y * 0.5 + 0.5) * rect.height
        return x >= left && x <= right && y >= top && y <= bottom ? [node.id] : []
      })
    }
    let cameraSaveTimer = 0
    let lastCameraSave = 0
    const canvasMove = bindCanvasMoveKeys()
    const animationPlayback = { active: false, baseRadius: orbit.radius }
    const detailPlayback = {
      active: false,
      startedAt: 0,
      swapped: false,
      fromX: 0,
      fromZ: 0,
      fromRadius: orbit.radius,
    }
    const applyOrbit = () => {
      applyCamera(camera, orbit)
      key.position.set(orbit.targetX + 6.5, 15, orbit.targetZ + 8.5)
      key.target.position.set(orbit.targetX, 0, orbit.targetZ)
      key.target.updateMatrixWorld()
      point.position.set(orbit.targetX, 8, orbit.targetZ + 4)
    }
    applyOrbit()

    const saveCameraView = (immediate = false) => {
      const write = () => {
        lastCameraSave = performance.now()
        setCameraViewRef.current({
          theta: orbit.theta,
          phi: orbit.phi,
          radius: orbit.radius,
          targetX: orbit.targetX,
          targetZ: orbit.targetZ,
        })
        usePipelineStore.getState().setLiveViewOrigin({ x: orbit.targetX, z: orbit.targetZ })
      }
      window.clearTimeout(cameraSaveTimer)
      if (immediate) {
        write()
        return
      }
      cameraSaveTimer = window.setTimeout(write, 180)
    }

    const applyStoredCamera = () => {
      window.clearTimeout(cameraSaveTimer)
      const next = usePipelineStore.getState().cameraView
      const view = next ? clampCameraView(next) : defaultCameraView(container.clientWidth)
      const center = regionCenter(clampRegion(usePipelineStore.getState().activeRegion))
      orbit.theta = view.theta
      orbit.phi = view.phi
      orbit.radius = view.radius
      orbit.targetX = center.x
      orbit.targetZ = center.z
      applyOrbit()
      lastCameraSave = performance.now()
      usePipelineStore.getState().setLiveViewOrigin({ x: orbit.targetX, z: orbit.targetZ })
    }
    applyStoredCameraRef.current = applyStoredCamera
    const unsubscribeCamera = usePipelineStore.subscribe((state, previous) => {
      if (state.cameraSyncId !== previous.cameraSyncId && !state.detailTransition) applyStoredCamera()
    })
    const unsubscribeVectorDraw = usePipelineStore.subscribe((state, previous) => {
      if (state.vectorDrawMode === previous.vectorDrawMode) return
      if (!state.vectorDrawMode) {
        vectorDraft = null
        vectorPreview.visible = false
      }
      canvas.style.cursor = state.vectorDrawMode ? 'crosshair' : 'default'
    })
    const rebuildRegionLayout = (floorValue: string) => {
      setRegionLayout(usePipelineStore.getState().regionCount)
      scene.remove(regionGuides)
      scene.remove(regionCenterMarks)
      regionGuides.geometry.dispose()
      if (regionGuides.material instanceof THREE.Material) regionGuides.material.dispose()
      regionCenterMarks.geometry.dispose()
      if (regionCenterMarks.material instanceof THREE.Material) regionCenterMarks.material.dispose()
      const next = sceneBackgroundColor(usePipelineStore.getState().backgroundColor)
      const nextFloor = sceneFloorColor(floorValue, next)
      regionGuides = createRegionGuides()
      regionCenterMarks = createRegionCenterMarks(nextFloor)
      scene.add(regionGuides)
      scene.add(regionCenterMarks)
    }
    const unsubscribeRegions = usePipelineStore.subscribe((state, previous) => {
      if (state.regionCount !== previous.regionCount) rebuildRegionLayout(state.floorColor)
    })

    const frameNodes = (framed: typeof nodesRef.current) => {
      const current = framed.length > 0 ? framed : nodesRef.current
      if (current.length === 0) {
        const center = regionCenter(clampRegion(usePipelineStore.getState().activeRegion))
        orbit.targetX = center.x
        orbit.targetZ = center.z
        orbit.radius = defaultCameraView(container.clientWidth).radius
        applyOrbit()
        return
      }
      let minX = Infinity
      let maxX = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity
      for (const node of current) {
        minX = Math.min(minX, node.position[0])
        maxX = Math.max(maxX, node.position[0])
        minZ = Math.min(minZ, node.position[2])
        maxZ = Math.max(maxZ, node.position[2])
      }
      orbit.targetX = (minX + maxX) / 2
      orbit.targetZ = (minZ + maxZ) / 2
      const span = Math.max(6, maxX - minX + 4, maxZ - minZ + 4)
      orbit.radius = THREE.MathUtils.clamp(span * 1.35, MIN_CAMERA_RADIUS, MAX_CAMERA_RADIUS)
      applyOrbit()
      saveCameraView(true)
    }
    const frameActiveRegion = () => {
      const region = clampRegion(usePipelineStore.getState().activeRegion)
      const framed = nodesRef.current.filter((node) => regionAt(node.position[0], node.position[2]) === region)
      if (framed.length > 0) {
        frameNodes(framed)
        return
      }
      const center = regionCenter(region)
      orbit.targetX = center.x
      orbit.targetZ = center.z
      orbit.radius = defaultCameraView(container.clientWidth).radius
      applyOrbit()
      saveCameraView(true)
    }
    fitAllRef.current = () => frameActiveRegion()
    zoomToSelectionRef.current = () => {
      const selectedIds = selectedNodeIdsRef.current
      const selected = nodesRef.current.filter((node) => selectedIds.includes(node.id))
      if (selected.length > 0) {
        frameNodes(selected)
        return
      }
      const edgeId = usePipelineStore.getState().selectedEdgeId
      const edge = nodesRef.current.length ? usePipelineStore.getState().edges.find((entry) => entry.id === edgeId) : null
      if (edge) {
        const framed = nodesRef.current.filter((node) => node.id === edge.source || node.id === edge.target)
        if (framed.length > 0) {
          frameNodes(framed)
          return
        }
      }
      frameActiveRegion()
    }

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    const projected = new THREE.Vector3()
    const timer = new THREE.Timer()
    timer.connect(document)
    let frameId = 0
    let disposed = false

    const resize = () => {
      const width = Math.max(container.clientWidth, 1)
      const height = Math.max(container.clientHeight, 1)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
    }

    const rebuildNodes = () => {
      const previousRotations = new Map(nodeRuntimes.map((runtime) => [runtime.id, runtime.group.rotation.y]))
      clearGroup(nodesGroup)
      nodeRuntimes.length = 0

      for (const node of nodesRef.current) {
        const group = new THREE.Group()
        group.position.set(node.position[0], node.position[1], node.position[2])
        group.rotation.y = previousRotations.get(node.id) ?? 0
        group.userData.nodeId = node.id
        const visual = new THREE.Group()
        visual.scale.setScalar(nodeSizeRef.current)

        const geometry = createNodeGeometry(node.shape)
        const nodeColor = hexColor(node.color)
        const bodyMaterial = new THREE.MeshPhysicalMaterial({
          color: nodeColor,
          metalness: 0.4,
          roughness: 0.32,
          clearcoat: 0.42,
          clearcoatRoughness: 0.24,
          envMapIntensity: 0.9,
          emissive: nodeColor.clone(),
          emissiveIntensity: 0.06,
        })
        applyNodeShader(bodyMaterial)
        const body = new THREE.Mesh(geometry, bodyMaterial)
        body.userData.nodeId = node.id
        body.castShadow = true
        body.receiveShadow = true

        const contactShadow = new THREE.Mesh(
          new THREE.CircleGeometry(0.98, 28),
          new THREE.MeshBasicMaterial({
            map: contactShadowMap,
            transparent: true,
            opacity: 0.9,
            depthWrite: false,
          }),
        )
        contactShadow.rotation.x = -Math.PI / 2
        contactShadow.position.y = GRID_Y - node.position[1] + 0.014
        contactShadow.scale.set(nodeSizeRef.current, nodeSizeRef.current, 1)
        contactShadow.renderOrder = -1

        const wireMaterial = new THREE.MeshBasicMaterial({
          color: hexColor(node.color),
          wireframe: true,
          transparent: true,
          opacity: 0,
        })
        const wire = new THREE.Mesh(geometry.clone(), wireMaterial)
        wire.scale.setScalar(1.02)
        wire.userData.nodeId = node.id

        visual.add(body, wire)
        let icon: THREE.Sprite | undefined
        if (node.icon) {
          const canvasIcon = document.createElement('canvas')
          canvasIcon.width = 64
          canvasIcon.height = 64
          const iconCtx = canvasIcon.getContext('2d')
          const image = nodeIconImage(node.icon, '#EDE6D9')
          const texture = new THREE.CanvasTexture(canvasIcon)
          const paintIcon = () => {
            if (!iconCtx) return
            iconCtx.clearRect(0, 0, 64, 64)
            iconCtx.drawImage(image, 0, 0, 64, 64)
            texture.needsUpdate = true
          }
          if (image.complete) paintIcon()
          else image.addEventListener('load', paintIcon, { once: true })
          icon = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: texture,
              transparent: true,
              depthTest: false,
            }),
          )
          icon.scale.set(0.72, 0.72, 1)
          icon.position.y = 0.08
          visual.add(icon)
        }
        group.add(visual, contactShadow)

        let detailMark: THREE.Sprite | undefined
        if (node.hasDetailView) {
          const canvasMark = document.createElement('canvas')
          canvasMark.width = 64
          canvasMark.height = 64
          const markCtx = canvasMark.getContext('2d')
          if (markCtx) paintDetailViewMark(markCtx, 64)
          const texture = new THREE.CanvasTexture(canvasMark)
          detailMark = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: texture,
              transparent: true,
              depthTest: false,
            }),
          )
          const size = nodeSizeRef.current
          detailMark.scale.set(0.58 * size, 0.58 * size, 1)
          detailMark.position.set(0, 1.32 * size, 0)
          detailMark.userData.nodeId = node.id
          detailMark.renderOrder = 5
          group.add(detailMark)
        }

        let pulseRing: THREE.Mesh | undefined
        if (node.hasPulseRing && node.id === 'otel') {
          pulseRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.08, 0.016, 12, 80),
            new THREE.MeshBasicMaterial({
              color: hexColor(node.color),
              transparent: true,
              opacity: 0.62,
            }),
          )
          pulseRing.rotation.x = Math.PI / 2
          visual.add(pulseRing)
        }

        const alertRing = new THREE.Mesh(
          new THREE.TorusGeometry(1.48, 0.045, 12, 64),
          new THREE.MeshBasicMaterial({
            color: 0xf27570,
            transparent: true,
            opacity: 0,
          }),
        )
        alertRing.rotation.x = Math.PI / 2
        visual.add(alertRing)

        nodesGroup.add(group)
        nodeRuntimes.push({
          id: node.id,
          group,
          visual,
          body,
          wire,
          contactShadow,
          pulseRing,
          alertRing,
          icon,
          detailMark,
          baseEmissive: 0.06,
        })
      }
    }

    const rebuildEdges = () => {
      const previousPacketTs = packetRuntimes.map((packet) => packet.t)
      clearGroup(edgesGroup)
      clearGroup(packetsGroup)
      edgeRuntimes.length = 0
      packetRuntimes.length = 0

      const alertState = usePipelineStore.getState()
      const renderEdges =
        alertState.alertActive &&
        alertState.alertSourceId &&
        alertState.alertTargetId &&
        alertState.alertSourceId !== alertState.alertTargetId
          ? [...edgesRef.current, alertRouteEdge(alertState.alertSourceId, alertState.alertTargetId)]
          : edgesRef.current

      for (const edge of renderEdges) {
        const geometry = edgeCurveGeometry(edge, nodesRef.current)
        if (!geometry) continue

        const start = new THREE.Vector3(...geometry.start)
        const end = new THREE.Vector3(...geometry.end)
        const mid = new THREE.Vector3(...geometry.control)
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end)
        const lineWidth = edgeLineWidth(edge)
        const edgeColor = hexColor(edge.color)
        const interrupted = alertState.interruptedEdgeIds
        const failed = alertState.failedNodeIds
        const sceneNodes = nodesRef.current
        const baseOpacity = edgeFlowOpacity(edge, interrupted, edgesRef.current, 0.78, sceneNodes, failed)
        const material = new THREE.MeshStandardMaterial({
          color: edgeColor,
          emissive: edgeColor.clone(),
          emissiveIntensity: 0.32,
          roughness: 0.36,
          metalness: 0.1,
          transparent: true,
          opacity: baseOpacity,
        })
        const mesh =
          edgeUsesBrokenDash(edge, interrupted, edgesRef.current, sceneNodes, failed)
            ? createDottedLink(curve, lineWidth, material)
            : new THREE.Mesh(new THREE.TubeGeometry(curve, 96, lineWidth, 12, false), material)
        mesh.userData.edgeId = edge.id
        edgesGroup.add(mesh)
        edgeRuntimes.push({
          id: edge.id,
          mesh,
          source: edge.source,
          target: edge.target,
          signalTag: edge.signalTag,
          baseOpacity,
        })

        const packetSize = edgePacketSize(edge)
        const packetShape = edgePacketShape(edge)
        const addPacket = (color: string, reverse: boolean, offset: number) => {
          const packetColor = hexColor(color)
          const packet = new THREE.Mesh(
            createPacketGeometry(packetShape, packetSize),
            new THREE.MeshStandardMaterial({
              color: packetColor,
              emissive: packetColor.clone(),
              emissiveIntensity: 0.62,
              roughness: 0.28,
              metalness: 0.14,
            }),
          )
          packetsGroup.add(packet)
          packetRuntimes.push({
            mesh: packet,
            curve,
            speed: edge.packetSpeed,
            t: offset,
            reverse,
            edgeId: edge.id,
            signalTag: edge.signalTag,
            shape: packetShape,
          })
        }

        if (edgeCarriesPackets(edge, interrupted, edgesRef.current, sceneNodes, failed)) {
          const copies = trafficModeRef.current === 'high' ? HIGH_LOAD_PACKET_COPIES : 1
          spawnPackets(edge, addPacket, copies)
        }
      }

      if (previousPacketTs.length === packetRuntimes.length) {
        packetRuntimes.forEach((packet, index) => {
          const previous = previousPacketTs[index]
          if (previous !== undefined) packet.t = previous
        })
      }
    }

    const handleMeshes: Record<EdgeHandle, THREE.Mesh> = {
      source: new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0x69bfe0, depthTest: false }),
      ),
      curve: new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xede6d9, depthTest: false }),
      ),
      target: new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0x69bfe0, depthTest: false }),
      ),
    }
    for (const handle of Object.values(handleMeshes)) {
      handle.renderOrder = 4
      edgeHandles.add(handle)
    }

    const updateEdgeHandles = () => {
      const embed = usePipelineStore.getState().embedMode
      const edge = edgesRef.current.find((entry) => entry.id === selectedEdgeIdRef.current)
      const geometry = edge ? edgeCurveGeometry(edge, nodesRef.current) : null
      const visible = Boolean(!embed && geometry && !recordCanvasRef.current)
      edgeHandles.visible = visible
      if (!geometry || !edge) return
      handleMeshes.source.position.set(...geometry.start)
      handleMeshes.curve.position.set(...geometry.mid)
      handleMeshes.target.position.set(...geometry.end)
      const color = hexColor(edge.color)
      if (handleMeshes.source.material instanceof THREE.MeshBasicMaterial) {
        handleMeshes.source.material.color.copy(color)
      }
      if (handleMeshes.target.material instanceof THREE.MeshBasicMaterial) {
        handleMeshes.target.material.color.copy(color)
      }
    }

    const rebuild = () => {
      rebuildNodes()
      rebuildEdges()
    }

    const applyNodeSize = () => {
      const size = nodeSizeRef.current
      for (const runtime of nodeRuntimes) {
        runtime.visual.scale.setScalar(size)
        runtime.contactShadow.scale.set(size, size, 1)
        if (runtime.detailMark) {
          runtime.detailMark.scale.set(0.58 * size, 0.58 * size, 1)
          runtime.detailMark.position.set(0, 1.32 * size, 0)
        }
      }
    }

    const applyBackground = (walls: string, floorValue: string) => {
      const next = sceneBackgroundColor(walls)
      const nextFloor = sceneFloorColor(floorValue, next)
      if (scene.background instanceof THREE.Color) {
        scene.background.set(next)
      } else {
        scene.background = new THREE.Color(next)
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.set(next)
      }
      if (floor.material instanceof THREE.MeshStandardMaterial) {
        floor.material.color.set(nextFloor)
      }
      if (regionCenterMarks.material instanceof THREE.LineBasicMaterial) {
        regionCenterMarks.material.color.set(contrastingLineColor(nextFloor))
      }
    }

    applyBackgroundRef.current = applyBackground
    rebuildRef.current = rebuild
    applyNodeSizeRef.current = applyNodeSize
    rebuildEdgesRef.current = rebuildEdges
    rebuild()
    resize()

    const connectedToSelection = (nodeId: string): boolean => {
      const selectedIds = selectedNodeIdsRef.current
      if (selectedIds.length === 0) return false
      if (selectedIds.includes(nodeId)) return true
      return edgesRef.current.some(
        (edge) =>
          (selectedIds.includes(edge.source) && edge.target === nodeId) ||
          (selectedIds.includes(edge.target) && edge.source === nodeId),
      )
    }

    const nodeMatchesSignal = (nodeId: string, signal: string): boolean =>
      edgesRef.current.some(
        (edge) =>
          edge.signalTag === signal && (edge.source === nodeId || edge.target === nodeId),
      )

    const updateLabels = () => {
      const width = container.clientWidth
      const height = container.clientHeight
      const labels = overlay.querySelectorAll<HTMLElement>('[data-label-id]')
      labels.forEach((label) => {
        const id = label.dataset.labelId
        const node = nodesRef.current.find((entry) => entry.id === id)
        if (!node) {
          label.style.opacity = '0'
          return
        }
        projected.set(
          node.position[0],
          node.position[1] + LABEL_Y_OFFSET * nodeSizeRef.current * labelDistanceRef.current,
          node.position[2],
        )
        projected.project(camera)
        const x = THREE.MathUtils.clamp((projected.x * 0.5 + 0.5) * width, 72, width - 72)
        const y = THREE.MathUtils.clamp((-projected.y * 0.5 + 0.5) * height, 18, height - 36)
        const behind = projected.z > 1
        label.style.transform = `translate(-50%, 6px) translate(${x}px, ${y}px)`
        label.style.opacity = behind ? '0' : '1'
      })

      const groupEls = overlay.querySelectorAll<HTMLElement>('[data-group-label-id]')
      groupEls.forEach((label) => {
        const id = label.dataset.groupLabelId
        const group = groupLabelsRef.current.find((entry) => entry.id === id)
        if (!group) {
          label.style.opacity = '0'
          return
        }
        projected.set(group.position[0], group.position[1], group.position[2])
        projected.project(camera)
        const x = THREE.MathUtils.clamp((projected.x * 0.5 + 0.5) * width, 72, width - 72)
        const y = THREE.MathUtils.clamp((-projected.y * 0.5 + 0.5) * height, 18, height - 36)
        const behind = projected.z > 1
        label.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px)`
        label.style.opacity = behind ? '0' : '1'
      })
    }

    const animate = () => {
      if (disposed) return
      frameId = window.requestAnimationFrame(animate)
      timer.update()
      const delta = Math.min(timer.getDelta(), 0.05)
      const elapsed = timer.getElapsed()
      const load = trafficModeRef.current === 'high' ? HIGH_LOAD_MULTIPLIER : 1
      const signal = selectedSignalRef.current
      const selectedIds = selectedNodeIdsRef.current
      const selected = selectedIds.length > 0
      const alerting = alertActiveRef.current

      const spin = Number.isFinite(spinSpeedRef.current) ? spinSpeedRef.current : DEFAULT_SPIN_SPEED
      const nodeSpinRate = Number.isFinite(nodeSpinSpeedRef.current)
        ? nodeSpinSpeedRef.current
        : DEFAULT_SPIN_SPEED

      let animationState = usePipelineStore.getState()
      if (animationState.detailTransition) {
        animationState.advanceDetailTransition()
        animationState = usePipelineStore.getState()
      }
      const detailTransition = animationState.detailTransition
      if (detailTransition) {
        if (!detailPlayback.active || detailPlayback.startedAt !== detailTransition.startedAt) {
          detailPlayback.active = true
          detailPlayback.startedAt = detailTransition.startedAt
          detailPlayback.swapped = false
          detailPlayback.fromX = orbit.targetX
          detailPlayback.fromZ = orbit.targetZ
          detailPlayback.fromRadius = orbit.radius
        }
        if (detailTransition.swapped && !detailPlayback.swapped) {
          detailPlayback.swapped = true
          orbit.targetX = detailTransition.kind === 'enter' ? 0 : detailTransition.nodeX
          orbit.targetZ = detailTransition.kind === 'enter' ? 0 : detailTransition.nodeZ
          orbit.radius = MIN_CAMERA_RADIUS
          detailPlayback.fromX = orbit.targetX
          detailPlayback.fromZ = orbit.targetZ
          detailPlayback.fromRadius = orbit.radius
        }
        const progress = detailTransitionProgress(detailTransition.startedAt)
        if (!detailTransition.swapped) {
          const t = easeInOut(progress / DETAIL_SWAP_AT)
          const diveX = detailTransition.kind === 'enter' ? detailTransition.nodeX : 0
          const diveZ = detailTransition.kind === 'enter' ? detailTransition.nodeZ : 0
          orbit.targetX = lerp(detailPlayback.fromX, diveX, t)
          orbit.targetZ = lerp(detailPlayback.fromZ, diveZ, t)
          orbit.radius = lerp(detailPlayback.fromRadius, MIN_CAMERA_RADIUS, t)
        } else {
          const dest = regionCenter(clampRegion(animationState.activeRegion))
          const destRadius = animationState.cameraView?.radius ?? orbit.radius
          const t = easeInOut((progress - DETAIL_SWAP_AT) / (1 - DETAIL_SWAP_AT))
          orbit.targetX = lerp(detailPlayback.fromX, dest.x, t)
          orbit.targetZ = lerp(detailPlayback.fromZ, dest.z, t)
          orbit.radius = lerp(detailPlayback.fromRadius, destRadius, t)
        }
        applyOrbit()
        animationState.setLiveViewOrigin({ x: orbit.targetX, z: orbit.targetZ })
      } else {
        detailPlayback.active = false
      }
      if (animationState.animationPlaying && canvasMove.held.size > 0) {
        animationState.stopRegionAnimation()
        animationState = usePipelineStore.getState()
      }
      if (!detailTransition && animationState.animationPlaying) {
        if (!animationPlayback.active) {
          animationPlayback.active = true
          animationPlayback.baseRadius = orbit.radius
        }
        const sample = sampleActiveAnimation(
          animationState.animationPlaybackStops,
          animationState.animationStops,
          animationState.animationOrigin,
          (performance.now() - animationState.animationStartedAt) / 1000,
          animationState.animationPlaybackLoop,
          animationState.animationPlaybackDuration ?? animationState.animationDuration,
        )
        orbit.targetX = sample.x
        orbit.targetZ = sample.z
        orbit.radius = THREE.MathUtils.clamp(
          animationPlayback.baseRadius + sample.travel * 10,
          MIN_CAMERA_RADIUS,
          MAX_CAMERA_RADIUS,
        )
        if (animationState.autoRotate && animationState.animationSpin && !orbit.dragging) {
          orbit.theta += 0.0016 * spin * (trafficModeRef.current === 'high' ? 1.35 : 1)
        }
        applyOrbit()
        animationState.setLiveViewOrigin({ x: sample.x, z: sample.z })
        animationState.setAnimationRegion(sample.region)
        saveCameraView(true)
        if (sample.done) animationState.finishRegionAnimation()
      } else if (!detailTransition) {
        animationPlayback.active = false
        const moving = canvasMove.held.size > 0
        if (moving) {
          const speed = Math.max(8, orbit.radius * 0.85) * (canvasMove.boosted() ? 1.8 : 1)
          const step = floorMoveFromOrbit(orbit.theta, canvasMove.held, speed * delta)
          orbit.targetX = clampWorldCoord(orbit.targetX + step.x)
          orbit.targetZ = clampWorldCoord(orbit.targetZ + step.z)
          applyOrbit()
          saveCameraView()
          if (nodeDrag) applyDraggedNodePosition(orbit.lastX, orbit.lastY)
          else if (labelDrag) applyDraggedLabelPosition(orbit.lastX, orbit.lastY)
          else if (edgeDrag) applyDraggedEdge(orbit.lastX, orbit.lastY)
        } else if (autoRotateRef.current && !orbit.dragging && !nodeDrag && !labelDrag && !marquee) {
          orbit.theta += 0.0016 * spin * (trafficModeRef.current === 'high' ? 1.35 : 1)
          applyOrbit()
          if (performance.now() - lastCameraSave > 1200) saveCameraView()
        }
      }

      for (const runtime of nodeRuntimes) {
        if (nodeSpinRef.current) {
          runtime.group.rotation.y += delta * 0.35 * nodeSpinRate
        }
        runtime.contactShadow.position.y = GRID_Y - runtime.group.position.y + 0.014
        const matchesSignal = !signal || nodeMatchesSignal(runtime.id, signal)
        const selectedRelated = !selected || connectedToSelection(runtime.id)
        const sceneNode = nodesRef.current.find((entry) => entry.id === runtime.id)
        const failed = nodeIsFailed(runtime.id, failedNodeIdsRef.current)
        const standby =
          sceneNode !== undefined &&
          nodeIsStandbyFailover(
            sceneNode,
            nodesRef.current,
            edgesRef.current,
            failedNodeIdsRef.current,
            usePipelineStore.getState().interruptedEdgeIds,
          )
        const dimmed = !matchesSignal || !selectedRelated || failed || standby
        const bodyOpacity = failed ? FAILED_NODE_OPACITY : standby ? STANDBY_NODE_OPACITY : dimmed ? 0.28 : 1
        const bodyMaterial = runtime.body.material
        const wireMaterial = runtime.wire.material
        if (bodyMaterial instanceof THREE.MeshStandardMaterial) {
          bodyMaterial.emissiveIntensity = failed
            ? 0.04
            : dimmed
              ? 0.08
              : selectedIds.includes(runtime.id)
                ? 0.22
                : runtime.baseEmissive
          if (bodyMaterial.transparent !== dimmed) {
            bodyMaterial.transparent = dimmed
            bodyMaterial.needsUpdate = true
          }
          bodyMaterial.opacity = bodyOpacity
          bodyMaterial.depthWrite = !dimmed
          runtime.body.castShadow = !dimmed
          setNodeShaderTime(bodyMaterial, elapsed)
        }
        const shadowMaterial = runtime.contactShadow.material
        if (shadowMaterial instanceof THREE.MeshBasicMaterial) {
          shadowMaterial.opacity = dimmed ? 0.22 : 0.9
        }
        if (wireMaterial instanceof THREE.MeshBasicMaterial) {
          wireMaterial.opacity = 0
        }
        if (runtime.detailMark) {
          const material = runtime.detailMark.material
          if (material instanceof THREE.SpriteMaterial) {
            material.opacity = failed || standby || dimmed ? 0.35 : 1
          }
        }
        if (runtime.pulseRing) {
          const pulse = 1 + Math.sin(elapsed * 2.4 * load) * 0.12
          runtime.pulseRing.scale.setScalar(pulse)
          const material = runtime.pulseRing.material
          if (material instanceof THREE.MeshBasicMaterial) {
            material.opacity = dimmed ? 0.1 : 0.42 + Math.sin(elapsed * 2.4 * load) * 0.14
          }
        }
        if (runtime.alertRing) {
          const material = runtime.alertRing.material
          if (material instanceof THREE.MeshBasicMaterial) {
            const node = nodesRef.current.find((entry) => entry.id === runtime.id)
            const showAlert =
              alerting && node !== undefined && nodeShowsAlert(node, alertSourceRef.current, alertTargetRef.current)
            if (failed) {
              runtime.alertRing.scale.setScalar(1)
              material.color.set(FAILED_NODE_COLOR)
              material.opacity = 0.72
            } else if (showAlert) {
              const pulse = 1 + Math.sin(elapsed * 5.2 * load) * 0.16
              runtime.alertRing.scale.setScalar(pulse)
              material.color.set(0xf27570)
              material.opacity = 0.45 + Math.sin(elapsed * 5.2 * load) * 0.4
            } else {
              runtime.alertRing.scale.setScalar(1)
              material.color.set(0xf27570)
              material.opacity = 0
            }
          }
        }
      }

      for (const runtime of edgeRuntimes) {
        const matchesSignal = !signal || runtime.signalTag === signal
        const selectedEdgeId = selectedEdgeIdRef.current
        const selectedRelated = selectedEdgeId
          ? runtime.id === selectedEdgeId
          : !selected || selectedIds.includes(runtime.source) || selectedIds.includes(runtime.target)
        const dimmed = !matchesSignal || !selectedRelated
        const material = runtime.mesh.material
        if (material instanceof THREE.MeshStandardMaterial) {
          material.opacity = dimmed ? 0.08 : selectedRelated && selected ? 0.9 : runtime.baseOpacity
        }
      }

      for (const packet of packetRuntimes) {
        const matchesSignal = !signal || packet.signalTag === signal
        const selectedEdgeId = selectedEdgeIdRef.current
        const selectedRelated = selectedEdgeId
          ? packet.edgeId === selectedEdgeId
          : !selected ||
            edgesRef.current.some(
              (edge) =>
                edge.id === packet.edgeId &&
                (selectedIds.includes(edge.source) || selectedIds.includes(edge.target)),
            )
        const visible = matchesSignal && selectedRelated
        packet.mesh.visible = visible
        if (!visible) continue
        const direction = packet.reverse ? -1 : 1
        packet.t += direction * packet.speed * load * delta
        if (packet.t > 1) packet.t -= 1
        if (packet.t < 0) packet.t += 1
        packet.mesh.position.copy(packet.curve.getPoint(packet.t))
        if (packet.shape !== 'sphere') {
          const tangent = packet.curve.getTangent(packet.t)
          if (packet.reverse) tangent.negate()
          if (tangent.lengthSq() > 0) {
            packet.mesh.quaternion.setFromUnitVectors(PACKET_AXIS, tangent.normalize())
          }
        }
      }

      updateLabels()
      updateEdgeHandles()
      renderer.render(scene, camera)
      paintRecordFrameRef.current?.()
    }

    paintRecordFrameRef.current = () => {
      const composite = recordCanvasRef.current
      const context = composite?.getContext('2d')
      if (!composite || !context) return
      paintSceneWithLabels(context, canvas, overlay)
    }

    const renderLiveCamera = () => {
      applyOrbit()
      updateLabels()
      renderer.render(scene, camera)
    }

    const nextFrame = () =>
      new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => resolve())
      })

    recordSceneRef.current = async (quality, duration, signal, format = 'webm', animation = false) => {
      const paintRecordFrame = paintRecordFrameRef.current
      if (!paintRecordFrame) throw new Error('3D canvas is not ready.')
      throwIfRecordingAborted(signal)
      saveCameraView(true)
      const liveCamera = {
        theta: orbit.theta,
        phi: orbit.phi,
        radius: orbit.radius,
        targetX: orbit.targetX,
        targetZ: orbit.targetZ,
      }
      const previousRatio = renderer.getPixelRatio()
      renderer.setPixelRatio(recordPixelRatio(quality))
      resize()
      orbit.theta = liveCamera.theta
      orbit.phi = liveCamera.phi
      orbit.radius = liveCamera.radius
      orbit.targetX = liveCamera.targetX
      orbit.targetZ = liveCamera.targetZ
      renderLiveCamera()
      try {
        await nextFrame()
        throwIfRecordingAborted(signal)
        orbit.theta = liveCamera.theta
        orbit.phi = liveCamera.phi
        orbit.radius = liveCamera.radius
        orbit.targetX = liveCamera.targetX
        orbit.targetZ = liveCamera.targetZ
        renderLiveCamera()
        await nextFrame()
        throwIfRecordingAborted(signal)
        orbit.theta = liveCamera.theta
        orbit.phi = liveCamera.phi
        orbit.radius = liveCamera.radius
        orbit.targetX = liveCamera.targetX
        orbit.targetZ = liveCamera.targetZ
        renderLiveCamera()

        const composite = document.createElement('canvas')
        composite.width = canvas.width
        composite.height = canvas.height
        const compositeContext = composite.getContext('2d')
        if (!compositeContext) {
          throw new Error('Canvas recording is not supported in this browser.')
        }
        if (format === 'webm' && typeof composite.captureStream !== 'function') {
          throw new Error('Canvas recording is not supported in this browser.')
        }
        recordCanvasRef.current = composite
        paintRecordFrame()
        if (format === 'gif') return await recordCanvasGif(composite, quality, duration, signal, animation)
        return await recordCanvasVideo(composite, quality, duration, signal, animation)
      } finally {
        recordCanvasRef.current = null
        renderer.setPixelRatio(previousRatio)
        resize()
        renderLiveCamera()
      }
    }

    exportImageRef.current = async (quality) => {
      const paintRecordFrame = paintRecordFrameRef.current
      if (!paintRecordFrame) throw new Error('3D canvas is not ready.')
      saveCameraView(true)
      const liveCamera = {
        theta: orbit.theta,
        phi: orbit.phi,
        radius: orbit.radius,
        targetX: orbit.targetX,
        targetZ: orbit.targetZ,
      }
      const previousRatio = renderer.getPixelRatio()
      renderer.setPixelRatio(recordPixelRatio(quality))
      resize()
      orbit.theta = liveCamera.theta
      orbit.phi = liveCamera.phi
      orbit.radius = liveCamera.radius
      orbit.targetX = liveCamera.targetX
      orbit.targetZ = liveCamera.targetZ
      renderLiveCamera()
      try {
        await nextFrame()
        orbit.theta = liveCamera.theta
        orbit.phi = liveCamera.phi
        orbit.radius = liveCamera.radius
        orbit.targetX = liveCamera.targetX
        orbit.targetZ = liveCamera.targetZ
        renderLiveCamera()
        await nextFrame()
        orbit.theta = liveCamera.theta
        orbit.phi = liveCamera.phi
        orbit.radius = liveCamera.radius
        orbit.targetX = liveCamera.targetX
        orbit.targetZ = liveCamera.targetZ
        renderLiveCamera()

        const composite = document.createElement('canvas')
        composite.width = canvas.width
        composite.height = canvas.height
        const compositeContext = composite.getContext('2d')
        if (!compositeContext) {
          throw new Error('Canvas image export is not supported in this browser.')
        }
        recordCanvasRef.current = composite
        paintRecordFrame()
        return await exportCanvasPng(composite, quality)
      } finally {
        recordCanvasRef.current = null
        renderer.setPixelRatio(previousRatio)
        resize()
        orbit.theta = liveCamera.theta
        orbit.phi = liveCamera.phi
        orbit.radius = liveCamera.radius
        orbit.targetX = liveCamera.targetX
        orbit.targetZ = liveCamera.targetZ
        renderLiveCamera()
      }
    }

    const setPointerFromEvent = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
    }

    const markHint = attachDetailViewMarkHint(container)

    const pickDetailViewMark = (clientX: number, clientY: number) => {
      if (usePipelineStore.getState().detailNodeId) return null
      setPointerFromEvent(clientX, clientY)
      const marks = nodeRuntimes.flatMap((runtime) => (runtime.detailMark ? [runtime.detailMark] : []))
      const hit = raycaster.intersectObjects(marks, false)[0]
      const nodeId = hit?.object.userData.nodeId
      return typeof nodeId === 'string' ? nodeId : null
    }

    const pickNode = (clientX: number, clientY: number) => {
      setPointerFromEvent(clientX, clientY)
      const meshes = nodeRuntimes.flatMap((runtime) =>
        runtime.detailMark ? [runtime.body, runtime.wire, runtime.detailMark] : [runtime.body, runtime.wire],
      )
      const hits = raycaster.intersectObjects(meshes, false)
      const hit = hits[0]
      const nodeId = hit?.object.userData.nodeId
      if (!hit || typeof nodeId !== 'string') return null
      return { nodeId, point: hit.point.clone() }
    }

    const projectPoint = (point: Vec3) => {
      const rect = canvas.getBoundingClientRect()
      projected.set(point[0], point[1], point[2])
      projected.project(camera)
      return {
        x: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
        behind: projected.z > 1,
      }
    }

    const screenDistanceTo = (clientX: number, clientY: number, point: Vec3) => {
      const screen = projectPoint(point)
      if (screen.behind) return Number.POSITIVE_INFINITY
      return Math.hypot(clientX - screen.x, clientY - screen.y)
    }

    const pickEdgeHandle = (clientX: number, clientY: number, edge: EdgeConfig): EdgeHandle | null => {
      const geometry = edgeCurveGeometry(edge, nodesRef.current)
      if (!geometry) return null
      if (screenDistanceTo(clientX, clientY, geometry.mid) <= 14) return 'curve'
      if (screenDistanceTo(clientX, clientY, geometry.start) <= 13) return 'source'
      if (screenDistanceTo(clientX, clientY, geometry.end) <= 13) return 'target'
      return null
    }

    const pickEdge = (clientX: number, clientY: number): EdgeConfig | null => {
      let best: EdgeConfig | null = null
      let bestDistance = 12
      for (const edge of [...edgesRef.current].reverse()) {
        const geometry = edgeCurveGeometry(edge, nodesRef.current)
        if (!geometry) continue
        for (const point of sampleEdgeCurve(geometry.start, geometry.control, geometry.end)) {
          const distance = screenDistanceTo(clientX, clientY, point)
          if (distance < bestDistance) {
            best = edge
            bestDistance = distance
          }
        }
      }
      return best
    }

    const beginEdgeDrag = (edge: EdgeConfig, handle: EdgeHandle, clientX: number, clientY: number) => {
      const geometry = edgeCurveGeometry(edge, nodesRef.current)
      if (!geometry) return false
      const anchorPoint = handle === 'curve' ? geometry.mid : handle === 'source' ? geometry.start : geometry.end
      const anchor = new THREE.Vector3(...anchorPoint)
      const lockZ = usePipelineStore.getState().lockZAxis === true
      const plane = new THREE.Plane()
      if (lockZ) {
        plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), anchor)
      } else {
        const normal = new THREE.Vector3()
        camera.getWorldDirection(normal)
        plane.setFromNormalAndCoplanarPoint(normal, anchor)
      }
      setPointerFromEvent(clientX, clientY)
      const hit = new THREE.Vector3()
      const grabbed = raycaster.ray.intersectPlane(plane, hit) ? hit : anchor
      edgeDrag = {
        id: edge.id,
        handle,
        plane,
        offset: anchor.clone().sub(grabbed),
        origin: structuredClone(edge),
        moved: false,
        historyRecorded: false,
      }
      nodeDrag = null
      labelDrag = null
      draggingNodeRef.current = false
      draggingLabelRef.current = false
      draggingEdgeRef.current = true
      orbit.dragging = false
      canvas.style.cursor = 'grabbing'
      usePipelineStore.getState().selectEdge(edge.id)
      setEditModeRef.current(true)
      return true
    }

    const applyDraggedEdge = (clientX: number, clientY: number) => {
      const drag = edgeDrag
      if (!drag) return
      const geometry = edgeCurveGeometry(drag.origin, nodesRef.current)
      if (!geometry) return
      setPointerFromEvent(clientX, clientY)
      const intersection = new THREE.Vector3()
      if (!raycaster.ray.intersectPlane(drag.plane, intersection)) return
      const nextPoint = intersection.add(drag.offset)
      const lockZ = usePipelineStore.getState().lockZAxis === true
      const lockedZ =
        drag.handle === 'curve' ? geometry.mid[2] : drag.handle === 'source' ? geometry.start[2] : geometry.end[2]
      const point: [number, number, number] = [nextPoint.x, nextPoint.y, lockZ ? lockedZ : nextPoint.z]
      let next = structuredClone(drag.origin)
      if (drag.handle === 'curve') {
        next = {
          ...next,
          curveOffset: curveOffsetFromMidpoint(geometry.start, geometry.end, point),
        }
      } else {
        next = settleEdgeEnd(next, drag.handle, point, nodesRef.current)
      }
      edgesRef.current = edgesRef.current.map((edge) => (edge.id === drag.id ? next : edge))
      rebuildEdges()
    }

    const pickOverlayId = (clientX: number, clientY: number, selector: string, key: 'groupLabelId' | 'labelId') => {
      const labels = [...overlay.querySelectorAll<HTMLElement>(selector)].reverse()
      for (const label of labels) {
        if (label.style.opacity === '0') continue
        const bounds = label.getBoundingClientRect()
        if (
          clientX >= bounds.left &&
          clientX <= bounds.right &&
          clientY >= bounds.top &&
          clientY <= bounds.bottom
        ) {
          const id = label.dataset[key]
          if (id) return id
        }
      }
      return null
    }

    const pickLabel = (clientX: number, clientY: number) =>
      pickOverlayId(clientX, clientY, '[data-group-label-id]', 'groupLabelId')

    const pickNodeLabel = (clientX: number, clientY: number) =>
      pickOverlayId(clientX, clientY, '[data-label-id]', 'labelId')

    const pickNodeAt = (clientX: number, clientY: number) => {
      const picked = pickNode(clientX, clientY)
      if (picked) return picked
      const nodeId = pickNodeLabel(clientX, clientY)
      if (!nodeId) return null
      const runtime = nodeRuntimes.find((entry) => entry.id === nodeId)
      if (!runtime) return null
      return { nodeId, point: runtime.group.position.clone() }
    }

    const floorPointFromEvent = (clientX: number, clientY: number): [number, number, number] => {
      setPointerFromEvent(clientX, clientY)
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2)
      const hit = new THREE.Vector3()
      if (!raycaster.ray.intersectPlane(plane, hit)) return [0, 0.2, 0]
      return [hit.x, 0.2, hit.z]
    }

    const vectorDrawEndAt = (clientX: number, clientY: number): VectorDrawEnd =>
      resolveVectorDrawEnd(
        floorPointFromEvent(clientX, clientY),
        nodesRef.current,
        pickNodeAt(clientX, clientY)?.nodeId ?? null,
        '3d',
      )

    const updateVectorPreview = () => {
      if (!vectorDraft) {
        vectorPreview.visible = false
        return
      }
      const positions = vectorPreviewGeometry.getAttribute('position')
      positions.setXYZ(0, vectorDraft.start.point[0], vectorDraft.start.point[1], vectorDraft.start.point[2])
      positions.setXYZ(1, vectorDraft.current.point[0], vectorDraft.current.point[1], vectorDraft.current.point[2])
      positions.needsUpdate = true
      vectorPreview.computeLineDistances()
      vectorPreview.visible = true
    }

    const finishVectorDraft = () => {
      if (!vectorDraft) return
      const draft = vectorDraft
      vectorDraft = null
      updateVectorPreview()
      usePipelineStore.getState().addDrawnEdge(draft.start, draft.current)
    }

    const additiveSelect = (event: PointerEvent) => event.shiftKey || event.metaKey || event.ctrlKey

    const hitTest = (clientX: number, clientY: number, additive: boolean) => {
      const picked = pickNodeAt(clientX, clientY)
      if (picked) {
        if (additive) toggleNodeSelectionRef.current(picked.nodeId)
        else selectNodeRef.current(picked.nodeId)
        setEditModeRef.current(true)
        return
      }
      const pickedEdge = pickEdge(clientX, clientY)
      if (pickedEdge) {
        usePipelineStore.getState().selectEdge(pickedEdge.id)
        setEditModeRef.current(true)
        return
      }
      if (!additive) {
        selectNodeRef.current(null)
      }
    }

    const clearSpacingGuides = () => {
      clearGroup(spacingGuides)
    }

    const showSpacingGuides = (segments: SpacingSegment[]) => {
      clearSpacingGuides()
      if (segments.length === 0) return
      spacingGuides.add(createSpacingGuideLines(segments))
    }

    const applyDraggedNodePosition = (clientX: number, clientY: number) => {
      const drag = nodeDrag
      if (!drag) return
      setPointerFromEvent(clientX, clientY)
      const intersection = new THREE.Vector3()
      if (!raycaster.ray.intersectPlane(drag.plane, intersection)) return
      const next = intersection.add(drag.offset)
      const anchorStart = drag.origins[drag.anchorId]
      if (!anchorStart) return
      const state = usePipelineStore.getState()
      const lockZ = state.lockZAxis === true
      const delta: Vec3 = [next.x - anchorStart[0], next.y - anchorStart[1], lockZ ? 0 : next.z - anchorStart[2]]
      const anchorFree = clampNodePosition(
        [anchorStart[0] + delta[0], anchorStart[1] + delta[1], anchorStart[2] + delta[2]],
        nodeSizeRef.current,
      )
      const guidesOn = state.spacingGuides !== false
      const spacing = guidesOn
        ? resolveNodeSpacing({
            anchorId: drag.anchorId,
            x: anchorFree[0],
            z: anchorFree[2],
            nodes: nodesRef.current.map((node) => ({
              id: node.id,
              x: node.position[0],
              z: node.position[2],
            })),
            movingIds: drag.ids,
            region: state.activeRegion,
            snapGrid: Boolean(state.snapToGrid),
          })
        : (() => {
            const snapped = snapNodeToGrid(anchorFree, Boolean(state.snapToGrid))
            return { x: snapped[0], z: snapped[2], segments: [] }
          })()
      const snapX = spacing.x - anchorFree[0]
      const snapZ = lockZ ? 0 : spacing.z - anchorFree[2]
      nodesRef.current = nodesRef.current.map((node) => {
        const origin = drag.origins[node.id]
        if (!origin) return node
        const position = clampNodePosition(
          [origin[0] + delta[0] + snapX, origin[1] + delta[1], lockZ ? origin[2] : origin[2] + delta[2] + snapZ],
          nodeSizeRef.current,
        )
        const runtime = nodeRuntimes.find((entry) => entry.id === node.id)
        runtime?.group.position.set(position[0], position[1], position[2])
        return { ...node, position }
      })
      showSpacingGuides(spacing.segments)
      rebuildEdges()
    }

    const applyDraggedLabelPosition = (clientX: number, clientY: number) => {
      const drag = labelDrag
      if (!drag) return
      setPointerFromEvent(clientX, clientY)
      const intersection = new THREE.Vector3()
      if (!raycaster.ray.intersectPlane(drag.plane, intersection)) return
      const next = clampLabelPosition([
        intersection.x + drag.offset.x,
        intersection.y + drag.offset.y,
        intersection.z + drag.offset.z,
      ])
      groupLabelsRef.current = groupLabelsRef.current.map((label) =>
        label.id === drag.id ? { ...label, position: next } : label,
      )
    }

    const onPointerDown = (event: PointerEvent) => {
      markHint.hide()
      try {
        canvas.setPointerCapture(event.pointerId)
      } catch {
        // Ignore capture failures from inactive pointers.
      }
      orbit.moved = false
      orbit.lastX = event.clientX
      orbit.lastY = event.clientY
      selectionLocked = false

      if (usePipelineStore.getState().embedMode) {
        nodeDrag = null
        labelDrag = null
        edgeDrag = null
        draggingNodeRef.current = false
        draggingLabelRef.current = false
        draggingEdgeRef.current = false
        usePipelineStore.getState().stopRegionAnimation()
        orbit.dragging = true
        canvas.style.cursor = 'grabbing'
        return
      }

      if (usePipelineStore.getState().vectorDrawMode && event.button === 0 && !event.altKey) {
        const end = vectorDrawEndAt(event.clientX, event.clientY)
        if (vectorDraft && !vectorDraft.dragging) {
          vectorDraft.current = end
          finishVectorDraft()
          skipDrawPointerUp = true
          return
        }
        vectorDraft = {
          start: end,
          current: end,
          startX: event.clientX,
          startY: event.clientY,
          dragging: true,
        }
        updateVectorPreview()
        canvas.style.cursor = 'crosshair'
        return
      }

      const selectedEdge = edgesRef.current.find((entry) => entry.id === selectedEdgeIdRef.current)
      const selectedHandle = selectedEdge ? pickEdgeHandle(event.clientX, event.clientY, selectedEdge) : null
      if (selectedEdge && selectedHandle && beginEdgeDrag(selectedEdge, selectedHandle, event.clientX, event.clientY)) {
        return
      }

      const pickedLabel = pickLabel(event.clientX, event.clientY)
      if (pickedLabel) {
        const label = groupLabelsRef.current.find((entry) => entry.id === pickedLabel)
        if (label) {
          const anchor = new THREE.Vector3(...label.position)
          const normal = new THREE.Vector3()
          camera.getWorldDirection(normal)
          const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, anchor)
          setPointerFromEvent(event.clientX, event.clientY)
          const hit = new THREE.Vector3()
          const grabbed = raycaster.ray.intersectPlane(plane, hit) ? hit : anchor
          labelDrag = {
            id: label.id,
            plane,
            offset: anchor.clone().sub(grabbed),
            moved: false,
            historyRecorded: false,
          }
          nodeDrag = null
          draggingNodeRef.current = false
          draggingLabelRef.current = true
          orbit.dragging = false
          canvas.style.cursor = 'grabbing'
          usePipelineStore.getState().selectLabel(label.id)
          return
        }
      }

      const picked = pickNodeAt(event.clientX, event.clientY)
      if (picked) {
        const runtime = nodeRuntimes.find((entry) => entry.id === picked.nodeId)
        if (runtime) {
          const additive = additiveSelect(event)
          const currentIds = usePipelineStore.getState().selectedNodeIds ?? []
          let dragIds: string[]
          if (additive) {
            toggleNodeSelectionRef.current(picked.nodeId)
            dragIds = usePipelineStore.getState().selectedNodeIds ?? []
            if (!dragIds.includes(picked.nodeId)) {
              nodeDrag = null
              draggingNodeRef.current = false
              orbit.dragging = false
              selectionLocked = true
              canvas.style.cursor = 'grab'
              setEditModeRef.current(true)
              return
            }
          } else if (currentIds.includes(picked.nodeId) && currentIds.length > 1) {
            dragIds = currentIds
          } else {
            selectNodeRef.current(picked.nodeId)
            dragIds = [picked.nodeId]
          }

          const origins: Record<string, Vec3> = {}
          for (const id of dragIds) {
            const node = nodesRef.current.find((entry) => entry.id === id)
            if (node) origins[id] = [...node.position]
          }
          const lockZ = usePipelineStore.getState().lockZAxis === true
          const plane = new THREE.Plane()
          if (lockZ) {
            plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), runtime.group.position)
          } else {
            const normal = new THREE.Vector3()
            camera.getWorldDirection(normal)
            plane.setFromNormalAndCoplanarPoint(normal, runtime.group.position)
          }
          nodeDrag = {
            ids: dragIds,
            anchorId: picked.nodeId,
            origins,
            plane,
            offset: runtime.group.position.clone().sub(picked.point),
            moved: false,
            historyRecorded: false,
            additive,
          }
          draggingNodeRef.current = true
          orbit.dragging = false
          canvas.style.cursor = 'grabbing'
          setEditModeRef.current(true)
          return
        }
      }

      const pickedEdge = pickEdge(event.clientX, event.clientY)
      if (pickedEdge) {
        const handle = pickEdgeHandle(event.clientX, event.clientY, pickedEdge) ?? 'curve'
        if (beginEdgeDrag(pickedEdge, handle, event.clientX, event.clientY)) return
      }

      nodeDrag = null
      draggingNodeRef.current = false
      if (event.altKey || event.button === 2) {
        usePipelineStore.getState().stopRegionAnimation()
        orbit.dragging = true
        canvas.style.cursor = 'grabbing'
        return
      }
      marquee = {
        startX: event.clientX,
        startY: event.clientY,
        currentX: event.clientX,
        currentY: event.clientY,
        additive: additiveSelect(event),
        moved: false,
      }
      orbit.dragging = false
      canvas.style.cursor = 'crosshair'
    }

    const onPointerMove = (event: PointerEvent) => {
      if (vectorDraft) {
        markHint.hide()
        vectorDraft.current = vectorDrawEndAt(event.clientX, event.clientY)
        updateVectorPreview()
        canvas.style.cursor = 'crosshair'
        return
      }

      if (marquee) {
        markHint.hide()
        marquee.currentX = event.clientX
        marquee.currentY = event.clientY
        if (Math.hypot(marquee.currentX - marquee.startX, marquee.currentY - marquee.startY) > 3) {
          marquee.moved = true
        }
        if (marquee.moved) drawMarquee(marquee)
        return
      }

      if (edgeDrag) {
        markHint.hide()
        const dx = event.clientX - orbit.lastX
        const dy = event.clientY - orbit.lastY
        if (Math.hypot(dx, dy) > 3) {
          edgeDrag.moved = true
          orbit.moved = true
          if (!edgeDrag.historyRecorded) {
            checkpointHistoryRef.current()
            edgeDrag.historyRecorded = true
          }
        }
        orbit.lastX = event.clientX
        orbit.lastY = event.clientY
        if (edgeDrag.moved) applyDraggedEdge(event.clientX, event.clientY)
        return
      }

      if (labelDrag) {
        markHint.hide()
        const dx = event.clientX - orbit.lastX
        const dy = event.clientY - orbit.lastY
        if (Math.hypot(dx, dy) > 3) {
          labelDrag.moved = true
          orbit.moved = true
          if (!labelDrag.historyRecorded) {
            checkpointHistoryRef.current()
            labelDrag.historyRecorded = true
          }
        }
        orbit.lastX = event.clientX
        orbit.lastY = event.clientY
        if (labelDrag.moved) {
          applyDraggedLabelPosition(event.clientX, event.clientY)
          const label = groupLabelsRef.current.find((entry) => entry.id === labelDrag?.id)
          if (label) moveGroupLabelRef.current(label.id, label.position)
        }
        return
      }

      if (nodeDrag) {
        markHint.hide()
        const dx = event.clientX - orbit.lastX
        const dy = event.clientY - orbit.lastY
        if (Math.hypot(dx, dy) > 3) {
          nodeDrag.moved = true
          orbit.moved = true
          if (!nodeDrag.historyRecorded) {
            checkpointHistoryRef.current()
            nodeDrag.historyRecorded = true
          }
        }
        orbit.lastX = event.clientX
        orbit.lastY = event.clientY
        if (nodeDrag.moved) applyDraggedNodePosition(event.clientX, event.clientY)
        return
      }

      if (!orbit.dragging) {
        const hoveringMark = Boolean(pickDetailViewMark(event.clientX, event.clientY))
        markHint.follow(hoveringMark, event.clientX, event.clientY)
        const hoveringLabel = pickLabel(event.clientX, event.clientY)
        const selectedEdge = edgesRef.current.find((entry) => entry.id === selectedEdgeIdRef.current)
        const hovering =
          hoveringMark ||
          Boolean(hoveringLabel) ||
          Boolean(pickNodeAt(event.clientX, event.clientY)) ||
          Boolean(pickEdge(event.clientX, event.clientY)) ||
          Boolean(selectedEdge && pickEdgeHandle(event.clientX, event.clientY, selectedEdge))
        if (usePipelineStore.getState().vectorDrawMode) {
          canvas.style.cursor = 'crosshair'
          return
        }
        if (hoveringMark) {
          canvas.style.cursor = 'pointer'
          return
        }
        if (usePipelineStore.getState().embedMode) {
          const hoveringId = pickNodeAt(event.clientX, event.clientY)?.nodeId
          const hoveringNode = nodesRef.current.find((entry) => entry.id === hoveringId)
          canvas.style.cursor = canOpenDetailView(hoveringNode, usePipelineStore.getState().detailNodeId)
            ? 'pointer'
            : hovering
              ? 'grab'
              : 'default'
          return
        }
        canvas.style.cursor = hovering ? 'grab' : 'default'
        return
      }
      markHint.hide()
      const dx = event.clientX - orbit.lastX
      const dy = event.clientY - orbit.lastY
      if (Math.hypot(dx, dy) > 3) orbit.moved = true
      orbit.lastX = event.clientX
      orbit.lastY = event.clientY
      orbit.theta -= dx * 0.0055
      orbit.phi = THREE.MathUtils.clamp(orbit.phi + dy * 0.0045, MIN_CAMERA_PHI, MAX_CAMERA_PHI)
      applyOrbit()
      saveCameraView()
    }

    const onPointerUp = (event: PointerEvent) => {
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId)
      }
      if (selectionLocked) {
        selectionLocked = false
        canvas.style.cursor = 'grab'
        return
      }
      if (skipDrawPointerUp) {
        skipDrawPointerUp = false
        canvas.style.cursor = usePipelineStore.getState().vectorDrawMode ? 'crosshair' : 'default'
        return
      }
      if (vectorDraft) {
        vectorDraft.current = vectorDrawEndAt(event.clientX, event.clientY)
        const dragged = Math.hypot(event.clientX - vectorDraft.startX, event.clientY - vectorDraft.startY) > 4
        if (dragged) {
          finishVectorDraft()
        } else {
          vectorDraft.dragging = false
          updateVectorPreview()
        }
        canvas.style.cursor = usePipelineStore.getState().vectorDrawMode ? 'crosshair' : 'default'
        return
      }
      if (marquee) {
        const box = marquee
        marquee = null
        hideMarquee()
        canvas.style.cursor = 'default'
        if (!box.moved) {
          hitTest(event.clientX, event.clientY, box.additive)
          return
        }
        const hits = nodesInMarquee(box)
        const next = box.additive
          ? [...(usePipelineStore.getState().selectedNodeIds ?? []), ...hits]
          : hits
        selectNodesRef.current(next)
        return
      }
      if (edgeDrag) {
        const dragged = edgeDrag
        edgeDrag = null
        draggingEdgeRef.current = false
        canvas.style.cursor = 'grab'
        const live = edgesRef.current.find((entry) => entry.id === dragged.id)
        if (dragged.moved && live) {
          const geometry = edgeCurveGeometry(live, nodesRef.current)
          const settled =
            dragged.handle === 'curve' || !geometry
              ? live
              : settleEdgeEnd(
                  live,
                  dragged.handle,
                  dragged.handle === 'source' ? geometry.start : geometry.end,
                  nodesRef.current,
                )
          usePipelineStore.getState().updateEdge(dragged.id, settled)
        } else if (!dragged.moved) {
          edgesRef.current = usePipelineStore.getState().edges
          rebuildEdges()
        }
        return
      }
      if (labelDrag) {
        const dragged = labelDrag
        labelDrag = null
        draggingLabelRef.current = false
        canvas.style.cursor = 'grab'
        if (dragged.moved) {
          const label = groupLabelsRef.current.find((entry) => entry.id === dragged.id)
          if (label) moveGroupLabelRef.current(dragged.id, label.position)
        }
        return
      }
      if (nodeDrag) {
        const dragged = nodeDrag
        nodeDrag = null
        draggingNodeRef.current = false
        canvas.style.cursor = 'grab'
        clearSpacingGuides()
        if (dragged.moved) {
          moveNodesRef.current(
            dragged.ids.flatMap((id) => {
              const node = nodesRef.current.find((entry) => entry.id === id)
              return node ? [{ id, position: node.position }] : []
            }),
          )
        } else if (!dragged.additive && dragged.ids.length > 1) {
          selectNodeRef.current(dragged.anchorId)
        }
        return
      }
      const wasDrag = orbit.moved
      orbit.dragging = false
      canvas.style.cursor = 'default'
      if (wasDrag) saveCameraView(true)
      if (!wasDrag && usePipelineStore.getState().embedMode) {
        const picked = pickNodeAt(event.clientX, event.clientY)
        const node = nodesRef.current.find((entry) => entry.id === picked?.nodeId)
        if (picked && canOpenDetailView(node, usePipelineStore.getState().detailNodeId)) {
          usePipelineStore.getState().enterDetailView(picked.nodeId)
        }
        return
      }
      if (!wasDrag && !usePipelineStore.getState().embedMode) {
        hitTest(event.clientX, event.clientY, additiveSelect(event))
      }
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (usePipelineStore.getState().detailTransition) return
      usePipelineStore.getState().stopRegionAnimation()
      orbit.radius = THREE.MathUtils.clamp(orbit.radius + event.deltaY * 0.012, MIN_CAMERA_RADIUS, MAX_CAMERA_RADIUS)
      applyOrbit()
      saveCameraView()
    }

    const activePointers = new Map<number, PointerEvent>()

    const onPointerDownCapture = (event: PointerEvent) => {
      if (usePipelineStore.getState().detailTransition) return
      activePointers.set(event.pointerId, event)
      if (activePointers.size === 2) {
        const points = [...activePointers.values()]
        const first = points[0]
        const second = points[1]
        if (first && second) {
          orbit.pinchDistance = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)
        }
        usePipelineStore.getState().stopRegionAnimation()
        orbit.dragging = false
        nodeDrag = null
        labelDrag = null
        marquee = null
        hideMarquee()
        draggingNodeRef.current = false
        draggingLabelRef.current = false
        return
      }
      onPointerDown(event)
    }

    const onPointerMoveCapture = (event: PointerEvent) => {
      if (activePointers.has(event.pointerId)) {
        activePointers.set(event.pointerId, event)
      }
      if (activePointers.size === 2) {
        const points = [...activePointers.values()]
        const first = points[0]
        const second = points[1]
        if (first && second && orbit.pinchDistance) {
          const distance = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)
          const scale = orbit.pinchDistance / Math.max(distance, 1)
          orbit.radius = THREE.MathUtils.clamp(
            orbit.radius * scale,
            MIN_CAMERA_RADIUS,
            MAX_CAMERA_RADIUS,
          )
          orbit.pinchDistance = distance
          applyOrbit()
          saveCameraView()
        }
        return
      }
      onPointerMove(event)
    }

    const onPointerUpCapture = (event: PointerEvent) => {
      activePointers.delete(event.pointerId)
      if (activePointers.size < 2) orbit.pinchDistance = null
      if (activePointers.size === 0) onPointerUp(event)
    }

    canvas.style.touchAction = 'none'
    const preventMenu = (event: Event) => event.preventDefault()
    canvas.addEventListener('contextmenu', preventMenu)
    const onPointerLeave = () => markHint.hide()
    canvas.addEventListener('pointerdown', onPointerDownCapture)
    canvas.addEventListener('pointermove', onPointerMoveCapture)
    canvas.addEventListener('pointerup', onPointerUpCapture)
    canvas.addEventListener('pointercancel', onPointerUpCapture)
    canvas.addEventListener('pointerleave', onPointerLeave)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    const onDoubleClick = (event: MouseEvent) => {
      if (usePipelineStore.getState().vectorDrawMode || usePipelineStore.getState().detailTransition) return
      const picked = pickNodeAt(event.clientX, event.clientY)
      if (!picked) return
      usePipelineStore.getState().enterDetailView(picked.nodeId)
    }
    canvas.addEventListener('dblclick', onDoubleClick)

    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)
    window.addEventListener('resize', resize)
    const onPageHide = () => saveCameraView(true)
    window.addEventListener('pagehide', onPageHide)

    animate()

    return () => {
      disposed = true
      unsubscribeCamera()
      unsubscribeVectorDraw()
      unsubscribeRegions()
      vectorPreviewGeometry.dispose()
      if (vectorPreview.material instanceof THREE.Material) vectorPreview.material.dispose()
      saveCameraView(true)
      window.clearTimeout(cameraSaveTimer)
      window.cancelAnimationFrame(frameId)
      canvasMove.dispose()
      rebuildRef.current = null
      applyNodeSizeRef.current = null
      rebuildEdgesRef.current = null
      applyBackgroundRef.current = null
      applyStoredCameraRef.current = null
      rendererRef.current = null
      paintRecordFrameRef.current = null
      recordCanvasRef.current = null
      recordSceneRef.current = null
      exportImageRef.current = null
      fitAllRef.current = null
      zoomToSelectionRef.current = null
      resizeObserver.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('pagehide', onPageHide)
      canvas.removeEventListener('contextmenu', preventMenu)
      canvas.removeEventListener('pointerdown', onPointerDownCapture)
      canvas.removeEventListener('pointermove', onPointerMoveCapture)
      canvas.removeEventListener('pointerup', onPointerUpCapture)
      canvas.removeEventListener('pointercancel', onPointerUpCapture)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('dblclick', onDoubleClick)
      markHint.dispose()
      clearGroup(nodesGroup)
      clearGroup(edgesGroup)
      clearGroup(packetsGroup)
      clearGroup(edgeHandles)
      scene.remove(
        floor,
        grid,
        regionGuides,
        regionCenterMarks,
        hemisphere,
        key,
        key.target,
        fill,
        rim,
        point,
        nodesGroup,
        edgesGroup,
        packetsGroup,
        edgeHandles,
      )
      floor.geometry.dispose()
      if (floor.material instanceof THREE.Material) floor.material.dispose()
      grid.geometry.dispose()
      disposeGridMaterial(grid)
      regionGuides.geometry.dispose()
      if (regionGuides.material instanceof THREE.Material) regionGuides.material.dispose()
      regionCenterMarks.geometry.dispose()
      if (regionCenterMarks.material instanceof THREE.Material) regionCenterMarks.material.dispose()
      environmentMap.dispose()
      contactShadowMap.dispose()
      timer.dispose()
      renderer.dispose()
      scene.clear()
    }
  }, [])

  useEffect(() => {
    if (draggingNodeRef.current) return
    rebuildRef.current?.()
  }, [nodeVisualKey, edges])

  useEffect(() => {
    rebuildEdgesRef.current?.()
  }, [trafficMode, alertActive, alertSourceId, alertTargetId, interruptedEdgeIds, failedNodeIds, selectedEdgeId])

  useEffect(() => {
    applyNodeSizeRef.current?.()
  }, [nodeSize])

  useEffect(() => {
    applyBackgroundRef.current?.(backgroundColor, floorColor)
  }, [backgroundColor, floorColor])

  useEffect(() => {
    const apply = () => {
      if (usePipelineStore.getState().detailTransition) return
      applyStoredCameraRef.current?.()
    }
    apply()
    return usePipelineStore.persist.onFinishHydration(apply)
  }, [cameraSyncId])

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      style={{ background: sceneBackgroundColor(backgroundColor) }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div
        ref={marqueeRef}
        className="pointer-events-none absolute hidden rounded-[4px] border border-[#69BFE0] bg-[#69BFE0]/15"
        style={{ display: 'none' }}
      />
      <div ref={overlayRef} className="pointer-events-none absolute inset-0 overflow-hidden">
        {nodes.map((node) => {
          const dimmed =
            (selectedSignal !== null &&
              !edges.some(
                (edge) =>
                  edge.signalTag === selectedSignal &&
                  (edge.source === node.id || edge.target === node.id),
              )) ||
            ((selectedNodeIds?.length ?? 0) > 0 &&
              !(selectedNodeIds ?? []).includes(node.id) &&
              !edges.some(
                (edge) =>
                  ((selectedNodeIds ?? []).includes(edge.source) && edge.target === node.id) ||
                  ((selectedNodeIds ?? []).includes(edge.target) && edge.source === node.id),
              )) ||
            nodeIsFailed(node.id, failedNodeIds) ||
            nodeIsStandbyFailover(node, nodes, edges, failedNodeIds, interruptedEdgeIds)
          return (
            <div
              key={node.id}
              data-label-id={node.id}
              className="absolute left-0 top-0 text-center"
              style={{
                opacity: 0,
              }}
            >
              <div
                className="whitespace-nowrap font-mono font-medium tracking-wide"
                style={{
                  color: isHexColor(labelColor) ? labelColor : DEFAULT_LABEL_COLOR,
                  fontSize: resolvedLabelSize,
                  opacity: dimmed ? 0.35 : 1,
                }}
              >
                {node.label}
              </div>
              <div
                className="hidden whitespace-nowrap font-mono sm:block"
                style={{
                  color: isHexColor(labelColor) ? labelColor : DEFAULT_LABEL_COLOR,
                  fontSize: subtitleFontSize,
                  opacity: dimmed ? 0.28 : 0.72,
                }}
              >
                {node.subtitle}
              </div>
            </div>
          )
        })}
        {groupLabels.map((group) => (
          <div
            key={group.id}
            data-group-label-id={group.id}
            className="absolute left-0 top-0 rounded-full border border-[#3a5558] bg-[rgba(10,18,20,0.88)] px-2 py-0.5 text-center"
            style={{ opacity: 0 }}
          >
            <div
              className="whitespace-nowrap font-mono font-semibold uppercase tracking-[0.14em]"
              style={{
                color: group.color && isHexColor(group.color) ? group.color : DEFAULT_LABEL_COLOR,
                fontSize: clampLabelFontSize(group.fontSize ?? DEFAULT_LABEL_FONT_SIZE),
              }}
            >
              {group.text}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
})

function nodeVisualSignature(nodes: NodeConfig[]): string {
  return nodes
    .map((node) =>
      [
        node.id,
        node.shape,
        node.color,
        node.hasPulseRing ? '1' : '0',
        node.hasDetailView ? '1' : '0',
        node.position[0],
        node.position[1],
        node.position[2],
        node.kind ?? 'primary',
        node.failoverFor ?? '',
        (node.failoverForIds ?? []).join(','),
        node.icon ?? '',
      ].join(':'),
    )
    .join('|')
}

const PACKET_AXIS = new THREE.Vector3(0, 1, 0)

function spawnPackets(
  edge: EdgeConfig,
  addPacket: (color: string, reverse: boolean, offset: number) => void,
  copies: number,
): void {
  const count = Math.max(1, copies)
  const addCopies = (color: string, reverse: boolean, start: number) => {
    for (let index = 0; index < count; index += 1) {
      const step = index / count
      const offset = reverse ? (start - step + 1) % 1 : (start + step) % 1
      addPacket(color, reverse, offset)
    }
  }

  if (edge.flowDirection === 'forward') {
    addCopies(edge.color, false, 0)
    return
  }
  if (edge.flowDirection === 'backward') {
    addCopies(edge.responseColor ?? edge.color, true, 1)
    return
  }
  addCopies(edge.color, false, 0)
  addCopies(edge.responseColor ?? DEFAULT_RESPONSE_COLOR, true, 0.5)
}

function disposeGridMaterial(grid: THREE.GridHelper): void {
  const material = grid.material
  if (Array.isArray(material)) {
    material.forEach((entry) => entry.dispose())
    return
  }
  material.dispose()
}
