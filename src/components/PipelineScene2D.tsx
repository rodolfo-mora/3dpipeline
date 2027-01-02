import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_FLOOR_COLOR,
  DEFAULT_LABEL_COLOR,
  DEFAULT_LABEL_DISTANCE,
  DEFAULT_LABEL_FONT_SIZE,
  DEFAULT_NODE_SIZE,
  HIGH_LOAD_MULTIPLIER,
  HIGH_LOAD_PACKET_COPIES,
  clampLabelDistance,
  clampLabelFontSize,
  clampLabelPosition,
  clampNodePosition,
  clampNodeSize,
  REGION_SIZE,
  clampRegion,
  regionAt,
  regionCenter,
  regionDividerOffsets,
  regionIds,
  setRegionLayout,
  worldLimit,
  snapNodeToGrid,
} from '../lib/constants'
import { bindCanvasMoveKeys, floorMoveFrom2D } from '../lib/canvasMove'
import {
  resolveNodeSpacing,
  spacingMarkTicks,
  type SpacingSegment,
} from '../lib/spacingGuides'
import { sampleActiveAnimation } from '../lib/regionAnimation'
import {
  DETAIL_SWAP_AT,
  detailTransitionProgress,
  easeInOut,
  lerp,
} from '../lib/detailTransition'
import { ALERT_COLOR, alertRouteEdge, nodeShowsAlert } from '../lib/alerts'
import {
  curveOffsetFromMidpoint,
  edgeCurveGeometry,
  sampleEdgeCurve,
  settleEdgeEnd,
  type EdgeHandle,
} from '../lib/edgeGeometry'
import { resolveVectorDrawEnd, type VectorDrawEnd } from '../lib/vectorDraw'
import { edgeCarriesPackets, edgeFlowOpacity, edgeUsesBrokenDash } from '../lib/failover'
import {
  FAILED_NODE_COLOR,
  FAILED_NODE_OPACITY,
  STANDBY_NODE_OPACITY,
  nodeIsFailed,
  nodeIsStandbyFailover,
} from '../lib/nodeFailover'
import { edgeLineWidth, edgePacketShape, edgePacketSize } from '../lib/links'
import { drawNodeIcon } from '../lib/nodeIcons'
import { drawNodeSilhouette } from '../lib/nodeSilhouettes'
import {
  exportCanvasPng,
  livePixelRatio,
  recordCanvasGif,
  recordCanvasVideo,
  recordPixelRatio,
  throwIfRecordingAborted,
} from '../lib/sceneRecord'
import { contrastingLineColor, derivedFloorHex } from '../lib/threeScene'
import { isHexColor } from '../lib/validation'
import { canOpenDetailView } from '../lib/detailViews'
import { attachDetailViewMarkHint, detailViewMarkHits, drawDetailViewMark } from '../lib/detailViewMark'
import { usePipelineStore } from '../store/usePipelineStore'
import {
  DEFAULT_RESPONSE_COLOR,
  type EdgeConfig,
  type ExportFormat,
  type ExportQuality,
  type GroupLabel,
  type NodeConfig,
  type PacketShape,
  type Vec3,
} from '../types/pipeline'
import type { PipelineSceneHandle } from './PipelineScene3D'

const MIN_SCALE = 10
const MAX_SCALE = 90
const NODE_RADIUS = 0.42

interface View2D {
  scale: number
  panX: number
  panZ: number
}

interface Packet2D {
  edgeId: string
  signalTag: string
  color: string
  reverse: boolean
  speed: number
  t: number
  size: number
  shape: PacketShape
}

interface NodeDrag {
  ids: string[]
  anchorId: string
  origins: Record<string, Vec3>
  grabX: number
  grabZ: number
  moved: boolean
  historyRecorded: boolean
}

interface LabelDrag {
  id: string
  grabX: number
  grabZ: number
  origin: Vec3
  moved: boolean
  historyRecorded: boolean
}

interface EdgeDrag {
  id: string
  handle: EdgeHandle
  grabX: number
  grabZ: number
  origin: EdgeConfig
  moved: boolean
  historyRecorded: boolean
}

interface Marquee {
  startX: number
  startY: number
  currentX: number
  currentY: number
  additive: boolean
  moved: boolean
}

function hexOr(value: string, fallback: string): string {
  return isHexColor(value) ? value : fallback
}

function channel(hex: string, index: number): number {
  const raw = hex.length === 4 ? hex[index + 1] + hex[index + 1] : hex.slice(1 + index * 2, 3 + index * 2)
  return Number.parseInt(raw, 16)
}

function colorDistance(a: string, b: string): number {
  return Math.hypot(channel(a, 0) - channel(b, 0), channel(a, 1) - channel(b, 1), channel(a, 2) - channel(b, 2))
}

function quadPoint(
  start: { x: number; y: number },
  control: { x: number; y: number },
  end: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const u = 1 - t
  return {
    x: u * u * start.x + 2 * u * t * control.x + t * t * end.x,
    y: u * u * start.y + 2 * u * t * control.y + t * t * end.y,
  }
}

function quadTangent(
  start: { x: number; y: number },
  control: { x: number; y: number },
  end: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  return {
    x: 2 * (1 - t) * (control.x - start.x) + 2 * t * (end.x - control.x),
    y: 2 * (1 - t) * (control.y - start.y) + 2 * t * (end.y - control.y),
  }
}

function drawArrowPacket(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  radius: number,
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(radius * 1.7, 0)
  ctx.lineTo(-radius * 0.15, radius * 0.95)
  ctx.lineTo(-radius * 0.15, radius * 0.38)
  ctx.lineTo(-radius * 1.35, radius * 0.38)
  ctx.lineTo(-radius * 1.35, -radius * 0.38)
  ctx.lineTo(-radius * 0.15, -radius * 0.38)
  ctx.lineTo(-radius * 0.15, -radius * 0.95)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

export const PipelineScene2D = forwardRef<PipelineSceneHandle>(function PipelineScene2D(_, ref) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const marqueeRef = useRef<HTMLDivElement>(null)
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
  const groupLabels = usePipelineStore((state) => state.groupLabels)
  const selectedNodeIds = usePipelineStore((state) => state.selectedNodeIds)
  const selectedEdgeId = usePipelineStore((state) => state.selectedEdgeId)
  const selectedSignal = usePipelineStore((state) => state.selectedSignal)
  const trafficMode = usePipelineStore((state) => state.trafficMode)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const alertSourceId = usePipelineStore((state) => state.alertSourceId)
  const alertTargetId = usePipelineStore((state) => state.alertTargetId)
  const interruptedEdgeIds = usePipelineStore((state) => state.interruptedEdgeIds)
  const failedNodeIds = usePipelineStore((state) => state.failedNodeIds)
  const backgroundColor = usePipelineStore((state) => state.backgroundColor)
  const floorColor = usePipelineStore((state) => state.floorColor)
  const labelColor = usePipelineStore((state) => state.labelColor)
  const labelFontSize = usePipelineStore((state) => state.labelFontSize)
  const labelDistance = usePipelineStore((state) => state.labelDistance)
  const nodeSize = usePipelineStore((state) => state.nodeSize)
  const nodesRef = useRef(nodes)
  const edgesRef = useRef(edges)
  const labelsRef = useRef(groupLabels)
  const selectedRef = useRef(selectedNodeIds)
  const selectedEdgeRef = useRef(selectedEdgeId)
  const signalRef = useRef(selectedSignal)
  const trafficRef = useRef(trafficMode)
  const alertRef = useRef(alertActive)
  const alertSourceRef = useRef(alertSourceId)
  const alertTargetRef = useRef(alertTargetId)
  const interruptedRef = useRef(interruptedEdgeIds)
  const failedNodeIdsRef = useRef(failedNodeIds)
  const backgroundRef = useRef(backgroundColor)
  const floorRef = useRef(floorColor)
  const labelColorRef = useRef(labelColor)
  const labelSizeRef = useRef(labelFontSize)
  const labelDistanceRef = useRef(clampLabelDistance(labelDistance ?? DEFAULT_LABEL_DISTANCE))
  const nodeSizeRef = useRef(clampNodeSize(nodeSize ?? DEFAULT_NODE_SIZE))
  const liveNodes = useRef<Record<string, Vec3>>({})
  const liveLabels = useRef<Record<string, Vec3>>({})
  const liveEdges = useRef<Record<string, EdgeConfig>>({})
  const spacingGuides = useRef<SpacingSegment[]>([])

  useEffect(() => {
    nodesRef.current = nodes
    edgesRef.current = edges
    labelsRef.current = groupLabels
    selectedRef.current = selectedNodeIds
    selectedEdgeRef.current = selectedEdgeId
    signalRef.current = selectedSignal
    trafficRef.current = trafficMode
    alertRef.current = alertActive
    alertSourceRef.current = alertSourceId
    alertTargetRef.current = alertTargetId
    interruptedRef.current = interruptedEdgeIds
    failedNodeIdsRef.current = failedNodeIds
    backgroundRef.current = backgroundColor
    floorRef.current = floorColor
    labelColorRef.current = labelColor
    labelSizeRef.current = labelFontSize
    labelDistanceRef.current = clampLabelDistance(labelDistance ?? DEFAULT_LABEL_DISTANCE)
    nodeSizeRef.current = clampNodeSize(nodeSize ?? DEFAULT_NODE_SIZE)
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
    interruptedEdgeIds,
    failedNodeIds,
    backgroundColor,
    floorColor,
    labelColor,
    labelFontSize,
    labelDistance,
    nodeSize,
  ])

  useImperativeHandle(ref, () => ({
    recordScene: (quality, duration, signal, format, animation) => {
      const record = recordSceneRef.current
      if (!record) return Promise.reject(new Error('2D canvas is not ready.'))
      return record(quality, duration, signal, format, animation)
    },
    exportImage: (quality) => {
      const exportImage = exportImageRef.current
      if (!exportImage) return Promise.reject(new Error('2D canvas is not ready.'))
      return exportImage(quality)
    },
    fitAll: () => fitAllRef.current?.(),
    zoomToSelection: () => zoomToSelectionRef.current?.(),
  }))

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const view: View2D = { scale: 28, panX: 0, panZ: 0 }
    let width = 1
    let height = 1
    let pixelRatio = livePixelRatio()
    let frameId = 0
    let disposed = false
    let fitted = false
    let packets: Packet2D[] = []
    let nodeDrag: NodeDrag | null = null
    let labelDrag: LabelDrag | null = null
    let edgeDrag: EdgeDrag | null = null
    let marquee: Marquee | null = null
    let vectorDraft: { start: VectorDrawEnd; current: VectorDrawEnd; startX: number; startY: number; dragging: boolean } | null =
      null
    let skipDrawPointerUp = false
    let panning = false
    let panLastX = 0
    let panLastY = 0
    let embedPointer: { x: number; y: number; moved: boolean } | null = null
    let lastTs = performance.now()
    let lastPointerX = 0
    let lastPointerY = 0
    const canvasMove = bindCanvasMoveKeys()
    const animationPlayback = { active: false, baseScale: 28 }
    const detailPlayback = {
      active: false,
      startedAt: 0,
      swapped: false,
      fromX: 0,
      fromZ: 0,
      fromScale: 28,
    }

    const nodePosition = (node: NodeConfig): Vec3 => liveNodes.current[node.id] ?? node.position
    const labelPosition = (label: GroupLabel): Vec3 => liveLabels.current[label.id] ?? label.position
    const currentEdges = (): EdgeConfig[] =>
      edgesRef.current.map((edge) => liveEdges.current[edge.id] ?? edge)
    const liveNodeMap = (): Record<string, Vec3> => {
      const live: Record<string, Vec3> = { ...liveNodes.current }
      for (const node of nodesRef.current) {
        if (!live[node.id]) live[node.id] = node.position
      }
      return live
    }

    const worldToScreen = (x: number, z: number) => ({
      x: width / 2 + (x - view.panX) * view.scale,
      y: height / 2 + (z - view.panZ) * view.scale,
    })

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      const x = clientX - rect.left
      const y = clientY - rect.top
      return {
        x: view.panX + (x - width / 2) / view.scale,
        z: view.panZ + (y - height / 2) / view.scale,
      }
    }

    const regionScale = () => Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(width, height) / (REGION_SIZE + 4)))

    const rememberViewOrigin = () => {
      usePipelineStore.getState().setLiveViewOrigin({ x: view.panX, z: view.panZ })
    }

    const frameRegion = (region: number) => {
      const center = regionCenter(region)
      view.panX = center.x
      view.panZ = center.z
      view.scale = regionScale()
      rememberViewOrigin()
    }

    const frameActiveRegion = () => {
      const region = clampRegion(usePipelineStore.getState().activeRegion)
      const framed = nodesRef.current.filter((node) => {
        const position = nodePosition(node)
        return regionAt(position[0], position[2]) === region
      })
      if (framed.length > 0) fitNodes(framed)
      else frameRegion(region)
    }

    const fitNodes = (framed: typeof nodesRef.current) => {
      if (framed.length === 0) {
        frameActiveRegion()
        return
      }
      let minX = Infinity
      let maxX = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity
      for (const node of framed) {
        const position = nodePosition(node)
        minX = Math.min(minX, position[0])
        maxX = Math.max(maxX, position[0])
        minZ = Math.min(minZ, position[2])
        maxZ = Math.max(maxZ, position[2])
      }
      const spanX = Math.max(4, maxX - minX + 3)
      const spanZ = Math.max(4, maxZ - minZ + 3)
      view.panX = (minX + maxX) / 2
      view.panZ = (minZ + maxZ) / 2
      view.scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(width / spanX, height / spanZ)))
      rememberViewOrigin()
    }
    fitAllRef.current = () => frameActiveRegion()
    zoomToSelectionRef.current = () => {
      const selectedIds = selectedRef.current ?? []
      const selected = nodesRef.current.filter((node) => selectedIds.includes(node.id))
      if (selected.length > 0) {
        fitNodes(selected)
        return
      }
      const edgeId = usePipelineStore.getState().selectedEdgeId
      const edge = usePipelineStore.getState().edges.find((entry) => entry.id === edgeId)
      if (edge) {
        fitNodes(nodesRef.current.filter((node) => node.id === edge.source || node.id === edge.target))
        return
      }
      frameActiveRegion()
    }

    const rebuildPackets = () => {
      packets = []
      const state = usePipelineStore.getState()
      const copies = state.trafficMode === 'high' ? HIGH_LOAD_PACKET_COPIES : 1
      const renderEdges =
        state.alertActive && state.alertSourceId && state.alertTargetId && state.alertSourceId !== state.alertTargetId
          ? [...state.edges, alertRouteEdge(state.alertSourceId, state.alertTargetId)]
          : state.edges
      const interrupted = state.interruptedEdgeIds
      const failed = state.failedNodeIds
      for (const edge of renderEdges) {
        if (!edgeCarriesPackets(edge, interrupted, state.edges, state.nodes, failed)) continue
        const add = (color: string, reverse: boolean, start: number) => {
          for (let index = 0; index < copies; index += 1) {
            const step = index / copies
            packets.push({
              edgeId: edge.id,
              signalTag: edge.signalTag,
              color,
              reverse,
              speed: edge.packetSpeed,
              t: reverse ? (start - step + 1) % 1 : (start + step) % 1,
              size: edgePacketSize(edge),
              shape: edgePacketShape(edge),
            })
          }
        }
        if (edge.flowDirection === 'backward') {
          add(edge.responseColor ?? edge.color, true, 1)
        } else if (edge.flowDirection === 'bidirectional') {
          add(edge.color, false, 0)
          add(edge.responseColor ?? DEFAULT_RESPONSE_COLOR, true, 0.5)
        } else {
          add(edge.color, false, 0)
        }
      }
    }

    const resize = () => {
      const rect = container.getBoundingClientRect()
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      canvas.width = Math.round(width * pixelRatio)
      canvas.height = Math.round(height * pixelRatio)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      if (!fitted && rect.width >= 2 && rect.height >= 2) {
        frameActiveRegion()
        fitted = true
      }
    }

    const nodeById = (id: string) => nodesRef.current.find((node) => node.id === id)

    const connectedToSelection = (nodeId: string): boolean => {
      const selectedIds = selectedRef.current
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
        (edge) => edge.signalTag === signal && (edge.source === nodeId || edge.target === nodeId),
      )

    const draw = (elapsed: number) => {
      setRegionLayout(usePipelineStore.getState().regionCount)
      const background = hexOr(backgroundRef.current, DEFAULT_BACKGROUND_COLOR)
      const floor = hexOr(floorRef.current, derivedFloorHex(background) || DEFAULT_FLOOR_COLOR)
      ctx.fillStyle = background
      ctx.fillRect(0, 0, width, height)

      ctx.strokeStyle = floor
      ctx.globalAlpha = 0.55
      ctx.lineWidth = 1
      const grid = view.scale
      const origin = worldToScreen(Math.floor(view.panX - width / 2 / view.scale) - 1, Math.floor(view.panZ - height / 2 / view.scale) - 1)
      const startX = origin.x % grid
      const startY = origin.y % grid
      ctx.beginPath()
      for (let x = startX; x < width; x += grid) {
        ctx.moveTo(x, 0)
        ctx.lineTo(x, height)
      }
      for (let y = startY; y < height; y += grid) {
        ctx.moveTo(0, y)
        ctx.lineTo(width, y)
      }
      ctx.stroke()
      ctx.globalAlpha = 0.42
      ctx.strokeStyle = '#69BFE0'
      ctx.lineWidth = 1.25
      const limit = worldLimit()
      for (const edge of regionDividerOffsets()) {
        const verticalStart = worldToScreen(edge, -limit)
        const verticalEnd = worldToScreen(edge, limit)
        ctx.beginPath()
        ctx.moveTo(verticalStart.x, verticalStart.y)
        ctx.lineTo(verticalEnd.x, verticalEnd.y)
        ctx.stroke()
        const horizontalStart = worldToScreen(-limit, edge)
        const horizontalEnd = worldToScreen(limit, edge)
        ctx.beginPath()
        ctx.moveTo(horizontalStart.x, horizontalStart.y)
        ctx.lineTo(horizontalEnd.x, horizontalEnd.y)
        ctx.stroke()
      }
      ctx.globalAlpha = 0.92
      ctx.strokeStyle = contrastingLineColor(floor)
      ctx.lineWidth = 1.75
      const arm = 1.8
      for (const region of regionIds()) {
        const center = regionCenter(region)
        const left = worldToScreen(center.x - arm, center.z)
        const right = worldToScreen(center.x + arm, center.z)
        const top = worldToScreen(center.x, center.z - arm)
        const bottom = worldToScreen(center.x, center.z + arm)
        ctx.beginPath()
        ctx.moveTo(left.x, left.y)
        ctx.lineTo(right.x, right.y)
        ctx.moveTo(top.x, top.y)
        ctx.lineTo(bottom.x, bottom.y)
        ctx.stroke()
      }
      ctx.lineWidth = 1
      ctx.globalAlpha = 1

      const signal = signalRef.current
      const selectedIds = selectedRef.current
      const selected = selectedIds.length > 0

      const renderEdges =
        alertRef.current &&
        alertSourceRef.current &&
        alertTargetRef.current &&
        alertSourceRef.current !== alertTargetRef.current
          ? [...edgesRef.current, alertRouteEdge(alertSourceRef.current, alertTargetRef.current)]
          : edgesRef.current

      for (const rawEdge of renderEdges) {
        const edge = liveEdges.current[rawEdge.id] ?? rawEdge
        const geometry = edgeCurveGeometry(edge, nodesRef.current, liveNodeMap())
        if (!geometry) continue
        const start = worldToScreen(geometry.start[0], geometry.start[2])
        const end = worldToScreen(geometry.end[0], geometry.end[2])
        const control = worldToScreen(geometry.control[0], geometry.control[2])
        const matchesSignal = !signal || edge.signalTag === signal
        const selectedEdgeId = selectedEdgeRef.current
        const selectedRelated = selectedEdgeId
          ? edge.id === selectedEdgeId
          : !selected || selectedIds.includes(edge.source) || selectedIds.includes(edge.target)
        const interrupted = interruptedRef.current
        const failed = failedNodeIdsRef.current
        const flowingOpacity = edgeFlowOpacity(edge, interrupted, edgesRef.current, 0.9, nodesRef.current, failed)
        ctx.globalAlpha = !matchesSignal || !selectedRelated ? 0.16 : flowingOpacity
        ctx.strokeStyle = hexOr(edge.color, edge.id === 'alert-route' ? ALERT_COLOR : '#8aa0a6')
        ctx.lineWidth = Math.max(1.2, edgeLineWidth(edge) * view.scale * 2.2)
        ctx.setLineDash(
          edgeUsesBrokenDash(edge, interrupted, edgesRef.current, nodesRef.current, failed)
            ? [ctx.lineWidth * 0.4, ctx.lineWidth * 1.8]
            : [],
        )
        ctx.beginPath()
        ctx.moveTo(start.x, start.y)
        ctx.quadraticCurveTo(control.x, control.y, end.x, end.y)
        ctx.stroke()
        ctx.setLineDash([])
      }
      if (vectorDraft) {
        const start = worldToScreen(vectorDraft.start.point[0], vectorDraft.start.point[2])
        const end = worldToScreen(vectorDraft.current.point[0], vectorDraft.current.point[2])
        ctx.globalAlpha = 0.9
        ctx.strokeStyle = '#69BFE0'
        ctx.lineWidth = 2
        ctx.setLineDash([6, 4])
        ctx.beginPath()
        ctx.moveTo(start.x, start.y)
        ctx.lineTo(end.x, end.y)
        ctx.stroke()
        ctx.setLineDash([])
      }
      ctx.globalAlpha = 1

      for (const packet of packets) {
        const rawEdge =
          edgesRef.current.find((entry) => entry.id === packet.edgeId) ??
          (packet.edgeId === 'alert-route' && alertSourceRef.current && alertTargetRef.current
            ? alertRouteEdge(alertSourceRef.current, alertTargetRef.current)
            : undefined)
        const edge = rawEdge ? (liveEdges.current[rawEdge.id] ?? rawEdge) : undefined
        if (!edge) continue
        const geometry = edgeCurveGeometry(edge, nodesRef.current, liveNodeMap())
        if (!geometry) continue
        const matchesSignal = !signal || packet.signalTag === signal
        const selectedEdgeId = selectedEdgeRef.current
        const selectedRelated = selectedEdgeId
          ? edge.id === selectedEdgeId
          : !selected || selectedIds.includes(edge.source) || selectedIds.includes(edge.target)
        if (!matchesSignal || !selectedRelated) continue
        const start = worldToScreen(geometry.start[0], geometry.start[2])
        const end = worldToScreen(geometry.end[0], geometry.end[2])
        const control = worldToScreen(geometry.control[0], geometry.control[2])
        const point = quadPoint(start, control, end, packet.t)
        const radius = Math.max(2.4, packet.size * view.scale * 1.15)
        ctx.fillStyle = hexOr(packet.color, '#EDE6D9')
        if (packet.shape === 'arrow') {
          const tangent = quadTangent(start, control, end, packet.t)
          const direction = packet.reverse ? -1 : 1
          drawArrowPacket(ctx, point.x, point.y, Math.atan2(tangent.y * direction, tangent.x * direction), radius)
        } else {
          ctx.beginPath()
          ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      const labelSize = clampLabelFontSize(labelSizeRef.current)
      const nodeLabelColor = hexOr(labelColorRef.current, DEFAULT_LABEL_COLOR)
      for (const node of nodesRef.current) {
        const position = nodePosition(node)
        const point = worldToScreen(position[0], position[2])
        const matchesSignal = !signal || nodeMatchesSignal(node.id, signal)
        const selectedRelated = !selected || connectedToSelection(node.id)
        const failed = nodeIsFailed(node.id, failedNodeIdsRef.current)
        const standby = nodeIsStandbyFailover(
          node,
          nodesRef.current,
          edgesRef.current,
          failedNodeIdsRef.current,
          interruptedRef.current,
        )
        const dimmed = !matchesSignal || !selectedRelated
        const radius = NODE_RADIUS * view.scale * nodeSizeRef.current
        ctx.globalAlpha = failed
          ? FAILED_NODE_OPACITY
          : standby
            ? STANDBY_NODE_OPACITY
            : dimmed
              ? 0.28
              : 1
        const nodeColor = hexOr(node.color, '#69BFE0')
        const lowContrast = colorDistance(nodeColor, background) < 48
        ctx.fillStyle = nodeColor
        ctx.strokeStyle = selectedIds.includes(node.id)
          ? '#EDE6D9'
          : lowContrast
            ? nodeLabelColor
            : 'rgba(237,230,217,0.45)'
        ctx.lineWidth = selectedIds.includes(node.id) || lowContrast ? 2 : 1
        drawNodeSilhouette(ctx, node.shape, point.x, point.y, radius)
        drawNodeIcon(ctx, node.icon, point.x, point.y, radius * 1.15, nodeLabelColor)
        if (node.hasDetailView) {
          drawDetailViewMark(ctx, point.x, point.y, radius)
        }
        if (failed) {
          ctx.globalAlpha = 0.9
          ctx.strokeStyle = FAILED_NODE_COLOR
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(point.x, point.y, radius + 6, 0, Math.PI * 2)
          ctx.stroke()
        } else if (alertRef.current && nodeShowsAlert(node, alertSourceRef.current, alertTargetRef.current)) {
          ctx.strokeStyle = '#F27570'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(point.x, point.y, radius + 6 + Math.sin(elapsed * 4) * 2, 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.fillStyle = nodeLabelColor
        ctx.font = `${labelSize}px "JetBrains Mono", ui-monospace, monospace`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        const labelGap = 8 * labelDistanceRef.current
        ctx.globalAlpha = failed || standby || dimmed ? 0.35 : 1
        ctx.fillText(node.label, point.x, point.y + radius + labelGap)
        ctx.globalAlpha = failed || standby || dimmed ? 0.2 : 0.72
        ctx.font = `${Math.max(7, labelSize - 1)}px "JetBrains Mono", ui-monospace, monospace`
        ctx.fillText(node.subtitle, point.x, point.y + radius + labelGap + labelSize + 2)
        ctx.globalAlpha = 1
      }

      for (const label of labelsRef.current) {
        const position = labelPosition(label)
        const point = worldToScreen(position[0], position[2])
        const size = clampLabelFontSize(label.fontSize ?? DEFAULT_LABEL_FONT_SIZE)
        ctx.font = `${size}px "JetBrains Mono", ui-monospace, monospace`
        const textWidth = ctx.measureText(label.text).width
        const padX = 8
        const padY = 4
        ctx.fillStyle = 'rgba(7, 12, 14, 0.72)'
        ctx.strokeStyle = 'rgba(237, 230, 217, 0.28)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(point.x - textWidth / 2 - padX, point.y - size / 2 - padY, textWidth + padX * 2, size + padY * 2, 4)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = hexOr(label.color ?? '', DEFAULT_LABEL_COLOR)
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(label.text, point.x, point.y)
      }

      const selectedEdge = currentEdges().find((edge) => edge.id === selectedEdgeRef.current)
      if (selectedEdge && !usePipelineStore.getState().embedMode) {
        const geometry = edgeCurveGeometry(selectedEdge, nodesRef.current, liveNodeMap())
        if (geometry) {
          const handles: { handle: EdgeHandle; point: Vec3; radius: number }[] = [
            { handle: 'source', point: geometry.start, radius: 6 },
            { handle: 'curve', point: geometry.mid, radius: 7 },
            { handle: 'target', point: geometry.end, radius: 6 },
          ]
          for (const entry of handles) {
            const screen = worldToScreen(entry.point[0], entry.point[2])
            ctx.beginPath()
            ctx.fillStyle = entry.handle === 'curve' ? '#EDE6D9' : hexOr(selectedEdge.color, '#69BFE0')
            ctx.strokeStyle = '#071014'
            ctx.lineWidth = 1.5
            ctx.arc(screen.x, screen.y, entry.radius, 0, Math.PI * 2)
            ctx.fill()
            ctx.stroke()
          }
        }
      }

      const guides = spacingGuides.current
      if (guides.length > 0) {
        ctx.save()
        ctx.strokeStyle = '#ff5ec8'
        ctx.lineWidth = 1.5
        ctx.globalAlpha = 0.95
        ctx.beginPath()
        for (const segment of guides) {
          const start = worldToScreen(segment.x1, segment.z1)
          const end = worldToScreen(segment.x2, segment.z2)
          ctx.moveTo(start.x, start.y)
          ctx.lineTo(end.x, end.y)
          for (const tick of spacingMarkTicks(segment)) {
            const tickStart = worldToScreen(tick.x1, tick.z1)
            const tickEnd = worldToScreen(tick.x2, tick.z2)
            ctx.moveTo(tickStart.x, tickStart.y)
            ctx.lineTo(tickEnd.x, tickEnd.y)
          }
        }
        ctx.stroke()
        ctx.restore()
      }
    }

    const animate = (ts: number) => {
      if (disposed) return
      frameId = window.requestAnimationFrame(animate)
      const delta = Math.min(0.05, (ts - lastTs) / 1000)
      lastTs = ts
      const load = trafficRef.current === 'high' ? HIGH_LOAD_MULTIPLIER : 1
      for (const packet of packets) {
        packet.t += (packet.reverse ? -1 : 1) * packet.speed * load * delta
        if (packet.t > 1) packet.t -= 1
        if (packet.t < 0) packet.t += 1
      }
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
          detailPlayback.fromX = view.panX
          detailPlayback.fromZ = view.panZ
          detailPlayback.fromScale = view.scale
        }
        if (detailTransition.swapped && !detailPlayback.swapped) {
          detailPlayback.swapped = true
          view.panX = detailTransition.kind === 'enter' ? 0 : detailTransition.nodeX
          view.panZ = detailTransition.kind === 'enter' ? 0 : detailTransition.nodeZ
          view.scale = MAX_SCALE
          detailPlayback.fromX = view.panX
          detailPlayback.fromZ = view.panZ
          detailPlayback.fromScale = view.scale
        }
        const progress = detailTransitionProgress(detailTransition.startedAt)
        if (!detailTransition.swapped) {
          const t = easeInOut(progress / DETAIL_SWAP_AT)
          const diveX = detailTransition.kind === 'enter' ? detailTransition.nodeX : 0
          const diveZ = detailTransition.kind === 'enter' ? detailTransition.nodeZ : 0
          view.panX = lerp(detailPlayback.fromX, diveX, t)
          view.panZ = lerp(detailPlayback.fromZ, diveZ, t)
          view.scale = lerp(detailPlayback.fromScale, MAX_SCALE, t)
        } else {
          const dest = regionCenter(clampRegion(animationState.activeRegion))
          const destScale = regionScale()
          const t = easeInOut((progress - DETAIL_SWAP_AT) / (1 - DETAIL_SWAP_AT))
          view.panX = lerp(detailPlayback.fromX, dest.x, t)
          view.panZ = lerp(detailPlayback.fromZ, dest.z, t)
          view.scale = lerp(detailPlayback.fromScale, destScale, t)
        }
        animationState.setLiveViewOrigin({ x: view.panX, z: view.panZ })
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
          animationPlayback.baseScale = view.scale
        }
        const sample = sampleActiveAnimation(
          animationState.animationPlaybackStops,
          animationState.animationStops,
          animationState.animationOrigin,
          (performance.now() - animationState.animationStartedAt) / 1000,
          animationState.animationPlaybackLoop,
          animationState.animationPlaybackDuration ?? animationState.animationDuration,
        )
        view.panX = sample.x
        view.panZ = sample.z
        const framed = regionScale()
        view.scale = Math.min(
          MAX_SCALE,
          Math.max(MIN_SCALE, animationPlayback.baseScale + (framed * 0.62 - animationPlayback.baseScale) * sample.travel),
        )
        animationState.setLiveViewOrigin({ x: sample.x, z: sample.z })
        animationState.setAnimationRegion(sample.region)
        if (sample.done) animationState.finishRegionAnimation()
      } else if (!detailTransition) {
        animationPlayback.active = false
        if (canvasMove.held.size > 0) {
          const speed = (420 / Math.max(view.scale, 1)) * (canvasMove.boosted() ? 1.8 : 1)
          const step = floorMoveFrom2D(canvasMove.held, speed * delta)
          view.panX += step.x
          view.panZ += step.z
          rememberViewOrigin()
          if (nodeDrag || labelDrag || edgeDrag) {
            onPointerMove({ clientX: lastPointerX, clientY: lastPointerY } as PointerEvent)
          }
        }
      }
      draw(ts / 1000)
    }

    const markHint = attachDetailViewMarkHint(container)

    const pickDetailViewMark = (clientX: number, clientY: number): string | null => {
      if (usePipelineStore.getState().detailNodeId) return null
      const rect = canvas.getBoundingClientRect()
      const x = clientX - rect.left
      const y = clientY - rect.top
      for (const node of [...nodesRef.current].reverse()) {
        if (!node.hasDetailView) continue
        const position = nodePosition(node)
        const point = worldToScreen(position[0], position[2])
        const radius = NODE_RADIUS * view.scale * nodeSizeRef.current
        if (detailViewMarkHits(x, y, point.x, point.y, radius)) return node.id
      }
      return null
    }

    const vectorDrawEndAt = (clientX: number, clientY: number): VectorDrawEnd => {
      const world = screenToWorld(clientX, clientY)
      return resolveVectorDrawEnd([world.x, 0.2, world.z], nodesRef.current, pickNode(clientX, clientY), 'floor')
    }

    const finishVectorDraft = () => {
      if (!vectorDraft) return
      const draft = vectorDraft
      vectorDraft = null
      usePipelineStore.getState().addDrawnEdge(draft.start, draft.current)
    }

    const pickNode = (clientX: number, clientY: number): string | null => {
      const rect = canvas.getBoundingClientRect()
      const x = clientX - rect.left
      const y = clientY - rect.top
      const labelSize = clampLabelFontSize(labelSizeRef.current)
      const labelGap = 8 * labelDistanceRef.current
      const subtitleSize = Math.max(7, labelSize - 1)
      for (const node of [...nodesRef.current].reverse()) {
        const position = nodePosition(node)
        const point = worldToScreen(position[0], position[2])
        const radius = NODE_RADIUS * view.scale * nodeSizeRef.current
        if ((x - point.x) ** 2 + (y - point.y) ** 2 <= (radius + 8) ** 2) return node.id
        if (node.hasDetailView && detailViewMarkHits(x, y, point.x, point.y, radius)) return node.id
        ctx.font = `${labelSize}px "JetBrains Mono", ui-monospace, monospace`
        const labelWidth = ctx.measureText(node.label).width
        ctx.font = `${subtitleSize}px "JetBrains Mono", ui-monospace, monospace`
        const subtitleWidth = ctx.measureText(node.subtitle).width
        const textWidth = Math.max(labelWidth, subtitleWidth)
        const labelTop = point.y + radius + labelGap
        const labelBottom = labelTop + labelSize + 2 + subtitleSize
        if (
          x >= point.x - textWidth / 2 - 6 &&
          x <= point.x + textWidth / 2 + 6 &&
          y >= labelTop - 2 &&
          y <= labelBottom + 4
        ) {
          return node.id
        }
      }
      return null
    }

    const screenDistance = (clientX: number, clientY: number, point: Vec3) => {
      const rect = canvas.getBoundingClientRect()
      const screen = worldToScreen(point[0], point[2])
      return Math.hypot(clientX - rect.left - screen.x, clientY - rect.top - screen.y)
    }

    const edgeGeometryOf = (edge: EdgeConfig) =>
      edgeCurveGeometry(edge, nodesRef.current, liveNodeMap())

    const pickEdgeHandle = (clientX: number, clientY: number, edge: EdgeConfig): EdgeHandle | null => {
      const geometry = edgeGeometryOf(edge)
      if (!geometry) return null
      if (screenDistance(clientX, clientY, geometry.mid) <= 12) return 'curve'
      if (screenDistance(clientX, clientY, geometry.start) <= 11) return 'source'
      if (screenDistance(clientX, clientY, geometry.end) <= 11) return 'target'
      return null
    }

    const distanceToSegment = (
      x: number,
      y: number,
      ax: number,
      ay: number,
      bx: number,
      by: number,
    ) => {
      const dx = bx - ax
      const dy = by - ay
      const length = dx * dx + dy * dy
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length))
      return Math.hypot(x - (ax + t * dx), y - (ay + t * dy))
    }

    const pickEdge = (clientX: number, clientY: number): EdgeConfig | null => {
      const rect = canvas.getBoundingClientRect()
      const x = clientX - rect.left
      const y = clientY - rect.top
      let best: EdgeConfig | null = null
      let bestDistance = 14
      for (const edge of [...currentEdges()].reverse()) {
        const geometry = edgeGeometryOf(edge)
        if (!geometry) continue
        const samples = sampleEdgeCurve(geometry.start, geometry.control, geometry.end, 32)
        for (let index = 1; index < samples.length; index += 1) {
          const start = worldToScreen(samples[index - 1][0], samples[index - 1][2])
          const end = worldToScreen(samples[index][0], samples[index][2])
          const distance = distanceToSegment(x, y, start.x, start.y, end.x, end.y)
          if (distance < bestDistance) {
            best = edge
            bestDistance = distance
          }
        }
      }
      return best
    }

    const pickLabel = (clientX: number, clientY: number): string | null => {
      const rect = canvas.getBoundingClientRect()
      const x = clientX - rect.left
      const y = clientY - rect.top
      for (const label of [...labelsRef.current].reverse()) {
        const position = labelPosition(label)
        const point = worldToScreen(position[0], position[2])
        const size = clampLabelFontSize(label.fontSize ?? DEFAULT_LABEL_FONT_SIZE)
        ctx.font = `${size}px "JetBrains Mono", ui-monospace, monospace`
        const textWidth = ctx.measureText(label.text).width
        if (
          x >= point.x - textWidth / 2 - 10 &&
          x <= point.x + textWidth / 2 + 10 &&
          y >= point.y - size / 2 - 6 &&
          y <= point.y + size / 2 + 6
        ) {
          return label.id
        }
      }
      return null
    }

    const hideMarquee = () => {
      const box = marqueeRef.current
      if (box) box.style.display = 'none'
    }

    const drawMarquee = (state: Marquee) => {
      const box = marqueeRef.current
      if (!box) return
      const bounds = container.getBoundingClientRect()
      box.style.display = 'block'
      box.style.left = `${Math.min(state.startX, state.currentX) - bounds.left}px`
      box.style.top = `${Math.min(state.startY, state.currentY) - bounds.top}px`
      box.style.width = `${Math.abs(state.currentX - state.startX)}px`
      box.style.height = `${Math.abs(state.currentY - state.startY)}px`
    }

    const nodesInMarquee = (state: Marquee): string[] => {
      const left = Math.min(state.startX, state.currentX)
      const right = Math.max(state.startX, state.currentX)
      const top = Math.min(state.startY, state.currentY)
      const bottom = Math.max(state.startY, state.currentY)
      return nodesRef.current.flatMap((node) => {
        const position = nodePosition(node)
        const point = worldToScreen(position[0], position[2])
        const rect = canvas.getBoundingClientRect()
        const x = rect.left + point.x
        const y = rect.top + point.y
        return x >= left && x <= right && y >= top && y <= bottom ? [node.id] : []
      })
    }

    const onPointerDown = (event: PointerEvent) => {
      lastPointerX = event.clientX
      lastPointerY = event.clientY
      markHint.hide()
      if (usePipelineStore.getState().detailTransition) return
      if (event.button === 1) return
      try {
        canvas.setPointerCapture(event.pointerId)
      } catch {
        // Ignore capture failures from inactive pointers.
      }
      if (usePipelineStore.getState().embedMode) {
        usePipelineStore.getState().stopRegionAnimation()
        panning = true
        panLastX = event.clientX
        panLastY = event.clientY
        embedPointer = { x: event.clientX, y: event.clientY, moved: false }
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
        canvas.style.cursor = 'crosshair'
        return
      }
      const additive = event.shiftKey || event.metaKey || event.ctrlKey
      const pickedLabel = event.button === 0 ? pickLabel(event.clientX, event.clientY) : null
      if (pickedLabel) {
        const label = labelsRef.current.find((entry) => entry.id === pickedLabel)
        if (!label) return
        const grab = screenToWorld(event.clientX, event.clientY)
        labelDrag = {
          id: label.id,
          grabX: grab.x,
          grabZ: grab.z,
          origin: [...labelPosition(label)],
          moved: false,
          historyRecorded: false,
        }
        usePipelineStore.getState().selectLabel(label.id)
        canvas.style.cursor = 'grabbing'
        return
      }

      const selectedEdge = currentEdges().find((edge) => edge.id === selectedEdgeRef.current)
      const selectedHandle =
        event.button === 0 && selectedEdge ? pickEdgeHandle(event.clientX, event.clientY, selectedEdge) : null
      if (selectedEdge && selectedHandle) {
        const grab = screenToWorld(event.clientX, event.clientY)
        edgeDrag = {
          id: selectedEdge.id,
          handle: selectedHandle,
          grabX: grab.x,
          grabZ: grab.z,
          origin: structuredClone(selectedEdge),
          moved: false,
          historyRecorded: false,
        }
        liveEdges.current[selectedEdge.id] = structuredClone(selectedEdge)
        usePipelineStore.getState().setEditMode(true)
        canvas.style.cursor = 'grabbing'
        return
      }

      const picked = event.button === 0 ? pickNode(event.clientX, event.clientY) : null
      if (picked) {
        const currentIds = usePipelineStore.getState().selectedNodeIds ?? []
        let dragIds: string[]
        if (additive) {
          usePipelineStore.getState().toggleNodeSelection(picked)
          dragIds = usePipelineStore.getState().selectedNodeIds ?? []
          if (!dragIds.includes(picked)) {
            usePipelineStore.getState().setEditMode(true)
            return
          }
        } else if (currentIds.includes(picked) && currentIds.length > 1) {
          dragIds = currentIds
        } else {
          usePipelineStore.getState().selectNode(picked)
          dragIds = [picked]
        }
        const origins: Record<string, Vec3> = {}
        for (const id of dragIds) {
          const node = nodeById(id)
          if (node) origins[id] = [...nodePosition(node)]
        }
        const grab = screenToWorld(event.clientX, event.clientY)
        nodeDrag = {
          ids: dragIds,
          anchorId: picked,
          origins,
          grabX: grab.x,
          grabZ: grab.z,
          moved: false,
          historyRecorded: false,
        }
        usePipelineStore.getState().setEditMode(true)
        canvas.style.cursor = 'grabbing'
        return
      }

      const pickedEdge = event.button === 0 ? pickEdge(event.clientX, event.clientY) : null
      if (pickedEdge) {
        usePipelineStore.getState().selectEdge(pickedEdge.id)
        usePipelineStore.getState().setEditMode(true)
        const handle = pickEdgeHandle(event.clientX, event.clientY, pickedEdge) ?? 'curve'
        const grab = screenToWorld(event.clientX, event.clientY)
        edgeDrag = {
          id: pickedEdge.id,
          handle: pickEdgeHandle(event.clientX, event.clientY, pickedEdge) ? handle : 'curve',
          grabX: grab.x,
          grabZ: grab.z,
          origin: structuredClone(pickedEdge),
          moved: false,
          historyRecorded: false,
        }
        liveEdges.current[pickedEdge.id] = structuredClone(pickedEdge)
        canvas.style.cursor = 'grabbing'
        return
      }

      if (event.altKey || event.button === 2) {
        usePipelineStore.getState().stopRegionAnimation()
        panning = true
        panLastX = event.clientX
        panLastY = event.clientY
        canvas.style.cursor = 'grabbing'
        return
      }

      marquee = {
        startX: event.clientX,
        startY: event.clientY,
        currentX: event.clientX,
        currentY: event.clientY,
        additive,
        moved: false,
      }
    }

    const onPointerMove = (event: PointerEvent) => {
      lastPointerX = event.clientX
      lastPointerY = event.clientY
      if (vectorDraft) {
        markHint.hide()
        vectorDraft.current = vectorDrawEndAt(event.clientX, event.clientY)
        if (
          vectorDraft.dragging &&
          Math.hypot(event.clientX - vectorDraft.startX, event.clientY - vectorDraft.startY) > 4
        ) {
          vectorDraft.dragging = true
        }
        canvas.style.cursor = 'crosshair'
        return
      }
      if (edgeDrag) {
        markHint.hide()
        const grab = screenToWorld(event.clientX, event.clientY)
        const geometry = edgeGeometryOf(edgeDrag.origin)
        if (!geometry) return
        let next = structuredClone(edgeDrag.origin)
        if (edgeDrag.handle === 'curve') {
          const midpoint: Vec3 = [
            geometry.mid[0] + (grab.x - edgeDrag.grabX),
            geometry.mid[1],
            geometry.mid[2] + (grab.z - edgeDrag.grabZ),
          ]
          next = {
            ...next,
            curveOffset: curveOffsetFromMidpoint(geometry.start, geometry.end, midpoint),
          }
        } else {
          const originPoint = edgeDrag.handle === 'source' ? geometry.start : geometry.end
          const point: Vec3 = [
            originPoint[0] + (grab.x - edgeDrag.grabX),
            originPoint[1],
            originPoint[2] + (grab.z - edgeDrag.grabZ),
          ]
          next = settleEdgeEnd(next, edgeDrag.handle, point, nodesRef.current, liveNodeMap(), 'floor')
        }
        liveEdges.current[edgeDrag.id] = next
        if (Math.hypot(grab.x - edgeDrag.grabX, grab.z - edgeDrag.grabZ) > 0.04) edgeDrag.moved = true
        return
      }
      if (labelDrag) {
        markHint.hide()
        const grab = screenToWorld(event.clientX, event.clientY)
        const next = clampLabelPosition([
          labelDrag.origin[0] + (grab.x - labelDrag.grabX),
          labelDrag.origin[1],
          labelDrag.origin[2] + (grab.z - labelDrag.grabZ),
        ])
        liveLabels.current[labelDrag.id] = next
        if (Math.hypot(grab.x - labelDrag.grabX, grab.z - labelDrag.grabZ) > 0.04) {
          labelDrag.moved = true
          if (!labelDrag.historyRecorded) {
            usePipelineStore.getState().checkpointHistory()
            labelDrag.historyRecorded = true
          }
          usePipelineStore.getState().moveGroupLabel(labelDrag.id, next)
        }
        return
      }
      if (nodeDrag) {
        markHint.hide()
        const grab = screenToWorld(event.clientX, event.clientY)
        const dx = grab.x - nodeDrag.grabX
        const dz = grab.z - nodeDrag.grabZ
        const anchorOrigin = nodeDrag.origins[nodeDrag.anchorId]
        if (anchorOrigin) {
          const anchorFree = clampNodePosition(
            [anchorOrigin[0] + dx, anchorOrigin[1], anchorOrigin[2] + dz],
            nodeSizeRef.current,
          )
          const state = usePipelineStore.getState()
          const guidesOn = state.spacingGuides !== false
          const spacing = guidesOn
            ? resolveNodeSpacing({
                anchorId: nodeDrag.anchorId,
                x: anchorFree[0],
                z: anchorFree[2],
                nodes: nodesRef.current.map((node) => {
                  const live = liveNodes.current[node.id]
                  const position = live ?? node.position
                  return { id: node.id, x: position[0], z: position[2] }
                }),
                movingIds: nodeDrag.ids,
                region: state.activeRegion,
                snapGrid: Boolean(state.snapToGrid),
              })
            : (() => {
                const snapped = snapNodeToGrid(anchorFree, Boolean(state.snapToGrid))
                return { x: snapped[0], z: snapped[2], segments: [] }
              })()
          const snapX = spacing.x - anchorFree[0]
          const snapZ = spacing.z - anchorFree[2]
          for (const id of nodeDrag.ids) {
            const origin = nodeDrag.origins[id]
            if (!origin) continue
            liveNodes.current[id] = clampNodePosition(
              [origin[0] + dx + snapX, origin[1], origin[2] + dz + snapZ],
              nodeSizeRef.current,
            )
          }
          spacingGuides.current = spacing.segments
        }
        if (Math.hypot(dx, dz) > 0.04) nodeDrag.moved = true
        return
      }
      if (panning) {
        markHint.hide()
        if (embedPointer && Math.hypot(event.clientX - embedPointer.x, event.clientY - embedPointer.y) > 3) {
          embedPointer.moved = true
        }
        view.panX -= (event.clientX - panLastX) / view.scale
        view.panZ -= (event.clientY - panLastY) / view.scale
        panLastX = event.clientX
        panLastY = event.clientY
        rememberViewOrigin()
        return
      }
      const hoveringMark = Boolean(pickDetailViewMark(event.clientX, event.clientY))
      markHint.follow(hoveringMark, event.clientX, event.clientY)
      if (usePipelineStore.getState().vectorDrawMode) {
        canvas.style.cursor = 'crosshair'
      } else if (hoveringMark) {
        canvas.style.cursor = 'pointer'
      } else if (usePipelineStore.getState().embedMode) {
        const picked = pickNode(event.clientX, event.clientY)
        const node = nodesRef.current.find((entry) => entry.id === picked)
        canvas.style.cursor = canOpenDetailView(node, usePipelineStore.getState().detailNodeId) ? 'pointer' : 'grab'
      }
      if (marquee) {
        markHint.hide()
        marquee.currentX = event.clientX
        marquee.currentY = event.clientY
        if (Math.hypot(marquee.currentX - marquee.startX, marquee.currentY - marquee.startY) > 4) {
          marquee.moved = true
          drawMarquee(marquee)
        }
      }
    }

    const onPointerUp = (event: PointerEvent) => {
      if (skipDrawPointerUp) {
        skipDrawPointerUp = false
        canvas.style.cursor = 'crosshair'
        return
      }
      if (vectorDraft) {
        vectorDraft.current = vectorDrawEndAt(event.clientX, event.clientY)
        const dragged = Math.hypot(event.clientX - vectorDraft.startX, event.clientY - vectorDraft.startY) > 4
        if (dragged) finishVectorDraft()
        else vectorDraft.dragging = false
        canvas.style.cursor = 'crosshair'
        return
      }
      if (edgeDrag) {
        if (edgeDrag.moved) {
          const live = liveEdges.current[edgeDrag.id]
          if (!edgeDrag.historyRecorded) usePipelineStore.getState().checkpointHistory()
          if (live) {
            const settled =
              edgeDrag.handle === 'curve'
                ? live
                : settleEdgeEnd(
                    live,
                    edgeDrag.handle,
                    edgeDrag.handle === 'source'
                      ? (live.sourcePoint ?? edgeGeometryOf(live)?.start ?? [0, 0.2, 0])
                      : (live.targetPoint ?? edgeGeometryOf(live)?.end ?? [0, 0.2, 0]),
                    nodesRef.current,
                    liveNodeMap(),
                    'floor',
                  )
            usePipelineStore.getState().updateEdge(edgeDrag.id, settled)
          }
        }
        delete liveEdges.current[edgeDrag.id]
        edgeDrag = null
      }
      if (labelDrag) {
        if (labelDrag.moved) {
          const position = liveLabels.current[labelDrag.id]
          if (!labelDrag.historyRecorded) usePipelineStore.getState().checkpointHistory()
          if (position) usePipelineStore.getState().moveGroupLabel(labelDrag.id, position)
        }
        delete liveLabels.current[labelDrag.id]
        labelDrag = null
      }
      if (nodeDrag) {
        if (nodeDrag.moved) {
          if (!nodeDrag.historyRecorded) usePipelineStore.getState().checkpointHistory()
          usePipelineStore.getState().moveNodes(
            nodeDrag.ids.flatMap((id) => {
              const position = liveNodes.current[id]
              return position ? [{ id, position }] : []
            }),
          )
        }
        for (const id of nodeDrag.ids) delete liveNodes.current[id]
        nodeDrag = null
        spacingGuides.current = []
      }
      if (marquee) {
        if (marquee.moved) {
          const ids = nodesInMarquee(marquee)
          if (marquee.additive) {
            const current = usePipelineStore.getState().selectedNodeIds ?? []
            usePipelineStore.getState().selectNodes([...new Set([...current, ...ids])])
          } else {
            usePipelineStore.getState().selectNodes(ids)
          }
        } else if (!marquee.additive) {
          usePipelineStore.getState().selectNode(null)
        }
        marquee = null
        hideMarquee()
      }
      const embedClick = embedPointer
      embedPointer = null
      panning = false
      canvas.style.cursor = 'grab'
      if (usePipelineStore.getState().embedMode && embedClick && !embedClick.moved) {
        const picked = pickNode(embedClick.x, embedClick.y)
        const node = nodesRef.current.find((entry) => entry.id === picked)
        if (picked && canOpenDetailView(node, usePipelineStore.getState().detailNodeId)) {
          usePipelineStore.getState().enterDetailView(picked)
        }
      }
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (usePipelineStore.getState().detailTransition) return
      usePipelineStore.getState().stopRegionAnimation()
      const before = screenToWorld(event.clientX, event.clientY)
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * (event.deltaY > 0 ? 0.92 : 1.08)))
      view.scale = next
      const after = screenToWorld(event.clientX, event.clientY)
      view.panX += before.x - after.x
      view.panZ += before.z - after.z
      rememberViewOrigin()
    }

    const onContextMenu = (event: Event) => event.preventDefault()

    const restoreLiveView = (liveView: View2D) => {
      view.scale = liveView.scale
      view.panX = liveView.panX
      view.panZ = liveView.panZ
    }

    recordSceneRef.current = async (quality, duration, signal, format = 'webm', animation = false) => {
      throwIfRecordingAborted(signal)
      const liveView = { scale: view.scale, panX: view.panX, panZ: view.panZ }
      const previousRatio = pixelRatio
      pixelRatio = recordPixelRatio(quality)
      resize()
      restoreLiveView(liveView)
      draw(performance.now() / 1000)
      try {
        if (format === 'gif') return await recordCanvasGif(canvas, quality, duration, signal, animation)
        return await recordCanvasVideo(canvas, quality, duration, signal, animation)
      } finally {
        pixelRatio = previousRatio
        resize()
        draw(performance.now() / 1000)
      }
    }

    exportImageRef.current = async (quality) => {
      const liveView = { scale: view.scale, panX: view.panX, panZ: view.panZ }
      const previousRatio = pixelRatio
      pixelRatio = recordPixelRatio(quality)
      resize()
      restoreLiveView(liveView)
      draw(performance.now() / 1000)
      try {
        const capture = document.createElement('canvas')
        capture.width = canvas.width
        capture.height = canvas.height
        const captureContext = capture.getContext('2d')
        if (!captureContext) {
          throw new Error('Canvas image export is not supported in this browser.')
        }
        captureContext.drawImage(canvas, 0, 0)
        return await exportCanvasPng(capture, quality)
      } finally {
        pixelRatio = previousRatio
        resize()
        restoreLiveView(liveView)
        draw(performance.now() / 1000)
      }
    }

    const observer = new ResizeObserver(resize)
    observer.observe(container)
    resize()
    rebuildPackets()
    canvas.style.cursor = usePipelineStore.getState().vectorDrawMode ? 'crosshair' : 'grab'
    const onPointerLeave = () => markHint.hide()
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)
    canvas.addEventListener('pointerleave', onPointerLeave)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('contextmenu', onContextMenu)
    const onDoubleClick = (event: MouseEvent) => {
      if (usePipelineStore.getState().vectorDrawMode || usePipelineStore.getState().detailTransition) return
      const picked = pickNode(event.clientX, event.clientY)
      if (!picked) return
      usePipelineStore.getState().enterDetailView(picked)
    }
    canvas.addEventListener('dblclick', onDoubleClick)
    frameId = window.requestAnimationFrame(animate)

    const unsubscribe = usePipelineStore.subscribe((state, previous) => {
      if (
        state.edges !== previous.edges ||
        state.trafficMode !== previous.trafficMode ||
        state.alertActive !== previous.alertActive ||
        state.alertSourceId !== previous.alertSourceId ||
        state.alertTargetId !== previous.alertTargetId ||
        state.interruptedEdgeIds !== previous.interruptedEdgeIds ||
        state.failedNodeIds !== previous.failedNodeIds ||
        state.nodes !== previous.nodes
      ) {
        rebuildPackets()
      }
      if (state.cameraSyncId !== previous.cameraSyncId && !state.detailTransition) {
        frameRegion(state.activeRegion)
      }
      if (state.vectorDrawMode !== previous.vectorDrawMode) {
        if (!state.vectorDrawMode) vectorDraft = null
        canvas.style.cursor = state.vectorDrawMode ? 'crosshair' : 'grab'
      }
    })
    const stopHydration = usePipelineStore.persist.onFinishHydration(() => {
      if (!disposed && width >= 2 && height >= 2) frameActiveRegion()
    })

    return () => {
      disposed = true
      recordSceneRef.current = null
      exportImageRef.current = null
      fitAllRef.current = null
      zoomToSelectionRef.current = null
      window.cancelAnimationFrame(frameId)
      canvasMove.dispose()
      observer.disconnect()
      unsubscribe()
      stopHydration()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('contextmenu', onContextMenu)
      canvas.removeEventListener('dblclick', onDoubleClick)
      markHint.dispose()
    }
  }, [])

  return (
    <div ref={containerRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div
        ref={marqueeRef}
        className="pointer-events-none absolute hidden border border-[var(--theme-accent)] bg-[var(--theme-accent)]/10"
      />
    </div>
  )
})
