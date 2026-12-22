import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_FLOOR_COLOR,
  DEFAULT_LABEL_COLOR,
  DEFAULT_LABEL_FONT_SIZE,
  HIGH_LOAD_MULTIPLIER,
  HIGH_LOAD_PACKET_COPIES,
  RECORD_DURATION_MS,
  RECORD_FILENAME,
  clampLabelFontSize,
  clampLabelPosition,
  clampNodePosition,
} from '../lib/constants'
import { ALERT_COLOR, alertRouteEdge, nodeShowsAlert } from '../lib/alerts'
import { edgeLineStyle, edgeLineWidth, edgePacketShape, edgePacketSize } from '../lib/links'
import { derivedFloorHex } from '../lib/threeScene'
import { isHexColor } from '../lib/validation'
import { usePipelineStore } from '../store/usePipelineStore'
import {
  DEFAULT_RESPONSE_COLOR,
  type GroupLabel,
  type NodeConfig,
  type NodeShape,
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

interface Marquee {
  startX: number
  startY: number
  currentX: number
  currentY: number
  additive: boolean
  moved: boolean
}

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined
  if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) return 'video/webm;codecs=vp9'
  if (MediaRecorder.isTypeSupported('video/webm')) return 'video/webm'
  return undefined
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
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

function drawNodeShape(
  ctx: CanvasRenderingContext2D,
  shape: NodeShape,
  x: number,
  y: number,
  radius: number,
): void {
  ctx.beginPath()
  if (shape === 'sphere' || shape === 'cylinder' || shape === 'torus') {
    ctx.arc(x, y, radius, 0, Math.PI * 2)
  } else if (shape === 'box' || shape === 'db') {
    const size = radius * 1.55
    ctx.roundRect(x - size / 2, y - size / 2, size, size, 3)
  } else if (shape === 'cone') {
    ctx.moveTo(x, y - radius)
    ctx.lineTo(x + radius * 0.9, y + radius * 0.75)
    ctx.lineTo(x - radius * 0.9, y + radius * 0.75)
    ctx.closePath()
  } else if (shape === 'octahedron' || shape === 'beacon') {
    ctx.moveTo(x, y - radius)
    ctx.lineTo(x + radius, y)
    ctx.lineTo(x, y + radius)
    ctx.lineTo(x - radius, y)
    ctx.closePath()
  } else {
    const sides = shape === 'helm' ? 6 : 8
    for (let index = 0; index < sides; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI * 2) / sides
      const px = x + Math.cos(angle) * radius
      const py = y + Math.sin(angle) * radius
      if (index === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
  }
  ctx.fill()
  ctx.stroke()
}

export const PipelineScene2D = forwardRef<PipelineSceneHandle>(function PipelineScene2D(_, ref) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const marqueeRef = useRef<HTMLDivElement>(null)
  const nodes = usePipelineStore((state) => state.nodes)
  const edges = usePipelineStore((state) => state.edges)
  const groupLabels = usePipelineStore((state) => state.groupLabels)
  const selectedNodeIds = usePipelineStore((state) => state.selectedNodeIds)
  const selectedSignal = usePipelineStore((state) => state.selectedSignal)
  const trafficMode = usePipelineStore((state) => state.trafficMode)
  const alertActive = usePipelineStore((state) => state.alertActive)
  const alertSourceId = usePipelineStore((state) => state.alertSourceId)
  const alertTargetId = usePipelineStore((state) => state.alertTargetId)
  const backgroundColor = usePipelineStore((state) => state.backgroundColor)
  const floorColor = usePipelineStore((state) => state.floorColor)
  const labelColor = usePipelineStore((state) => state.labelColor)
  const labelFontSize = usePipelineStore((state) => state.labelFontSize)
  const nodesRef = useRef(nodes)
  const edgesRef = useRef(edges)
  const labelsRef = useRef(groupLabels)
  const selectedRef = useRef(selectedNodeIds)
  const signalRef = useRef(selectedSignal)
  const trafficRef = useRef(trafficMode)
  const alertRef = useRef(alertActive)
  const alertSourceRef = useRef(alertSourceId)
  const alertTargetRef = useRef(alertTargetId)
  const backgroundRef = useRef(backgroundColor)
  const floorRef = useRef(floorColor)
  const labelColorRef = useRef(labelColor)
  const labelSizeRef = useRef(labelFontSize)
  const liveNodes = useRef<Record<string, Vec3>>({})
  const liveLabels = useRef<Record<string, Vec3>>({})

  useEffect(() => {
    nodesRef.current = nodes
    edgesRef.current = edges
    labelsRef.current = groupLabels
    selectedRef.current = selectedNodeIds
    signalRef.current = selectedSignal
    trafficRef.current = trafficMode
    alertRef.current = alertActive
    alertSourceRef.current = alertSourceId
    alertTargetRef.current = alertTargetId
    backgroundRef.current = backgroundColor
    floorRef.current = floorColor
    labelColorRef.current = labelColor
    labelSizeRef.current = labelFontSize
  }, [
    nodes,
    edges,
    groupLabels,
    selectedNodeIds,
    selectedSignal,
    trafficMode,
    alertActive,
    alertSourceId,
    alertTargetId,
    backgroundColor,
    floorColor,
    labelColor,
    labelFontSize,
  ])

  useImperativeHandle(ref, () => ({
    recordFiveSeconds: () =>
      new Promise<void>((resolve, reject) => {
        const canvas = canvasRef.current
        if (!canvas) {
          reject(new Error('2D canvas is not ready.'))
          return
        }
        if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
          reject(new Error('Canvas recording is not supported in this browser.'))
          return
        }
        const mimeType = pickRecorderMime()
        const stream = canvas.captureStream(30)
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
        const chunks: Blob[] = []
        recorder.ondataavailable = (event: BlobEvent) => {
          if (event.data.size > 0) chunks.push(event.data)
        }
        recorder.onerror = () => {
          stream.getTracks().forEach((track) => track.stop())
          reject(new Error('Recording failed.'))
        }
        recorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop())
          const blob = new Blob(chunks, { type: mimeType ?? 'video/webm' })
          downloadBlob(blob, RECORD_FILENAME)
          resolve()
        }
        recorder.start()
        window.setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop()
        }, RECORD_DURATION_MS)
      }),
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
    let frameId = 0
    let disposed = false
    let fitted = false
    let packets: Packet2D[] = []
    let nodeDrag: NodeDrag | null = null
    let labelDrag: LabelDrag | null = null
    let marquee: Marquee | null = null
    let panning = false
    let panLastX = 0
    let panLastY = 0
    let lastTs = performance.now()

    const nodePosition = (node: NodeConfig): Vec3 => liveNodes.current[node.id] ?? node.position
    const labelPosition = (label: GroupLabel): Vec3 => liveLabels.current[label.id] ?? label.position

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

    const fitView = () => {
      const current = nodesRef.current
      if (current.length === 0) {
        view.scale = 28
        view.panX = 0
        view.panZ = 0
        return
      }
      let minX = Infinity
      let maxX = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity
      for (const node of current) {
        const position = nodePosition(node)
        minX = Math.min(minX, position[0])
        maxX = Math.max(maxX, position[0])
        minZ = Math.min(minZ, position[2])
        maxZ = Math.max(maxZ, position[2])
      }
      for (const label of labelsRef.current) {
        const position = labelPosition(label)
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
    }

    const rebuildPackets = () => {
      packets = []
      const state = usePipelineStore.getState()
      const copies = state.trafficMode === 'high' ? HIGH_LOAD_PACKET_COPIES : 1
      const renderEdges =
        state.alertActive && state.alertSourceId && state.alertTargetId && state.alertSourceId !== state.alertTargetId
          ? [...state.edges, alertRouteEdge(state.alertSourceId, state.alertTargetId)]
          : state.edges
      for (const edge of renderEdges) {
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
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (!fitted) {
        fitView()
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
      ctx.globalAlpha = 1

      const signal = signalRef.current
      const selectedIds = selectedRef.current
      const selected = selectedIds.length > 0
      const nodeMap = new Map(nodesRef.current.map((node) => [node.id, node]))

      const renderEdges =
        alertRef.current &&
        alertSourceRef.current &&
        alertTargetRef.current &&
        alertSourceRef.current !== alertTargetRef.current
          ? [...edgesRef.current, alertRouteEdge(alertSourceRef.current, alertTargetRef.current)]
          : edgesRef.current

      for (const edge of renderEdges) {
        const source = nodeMap.get(edge.source)
        const target = nodeMap.get(edge.target)
        if (!source || !target) continue
        const sourcePos = nodePosition(source)
        const targetPos = nodePosition(target)
        const start = worldToScreen(sourcePos[0], sourcePos[2])
        const end = worldToScreen(targetPos[0], targetPos[2])
        const control = worldToScreen(
          (sourcePos[0] + targetPos[0]) / 2 + edge.curveOffset[0],
          (sourcePos[2] + targetPos[2]) / 2 + edge.curveOffset[2],
        )
        const matchesSignal = !signal || edge.signalTag === signal
        const selectedRelated =
          !selected || selectedIds.includes(edge.source) || selectedIds.includes(edge.target)
        ctx.globalAlpha = !matchesSignal || !selectedRelated ? 0.16 : 0.9
        ctx.strokeStyle = hexOr(edge.color, edge.id === 'alert-route' ? ALERT_COLOR : '#8aa0a6')
        ctx.lineWidth = Math.max(1.2, edgeLineWidth(edge) * view.scale * 2.2)
        ctx.setLineDash(edgeLineStyle(edge) === 'dotted' ? [ctx.lineWidth * 0.4, ctx.lineWidth * 1.8] : [])
        ctx.beginPath()
        ctx.moveTo(start.x, start.y)
        ctx.quadraticCurveTo(control.x, control.y, end.x, end.y)
        ctx.stroke()
        ctx.setLineDash([])
      }
      ctx.globalAlpha = 1

      for (const packet of packets) {
        const edge =
          edgesRef.current.find((entry) => entry.id === packet.edgeId) ??
          (packet.edgeId === 'alert-route' && alertSourceRef.current && alertTargetRef.current
            ? alertRouteEdge(alertSourceRef.current, alertTargetRef.current)
            : undefined)
        if (!edge) continue
        const source = nodeMap.get(edge.source)
        const target = nodeMap.get(edge.target)
        if (!source || !target) continue
        const matchesSignal = !signal || packet.signalTag === signal
        const selectedRelated =
          !selected || selectedIds.includes(edge.source) || selectedIds.includes(edge.target)
        if (!matchesSignal || !selectedRelated) continue
        const sourcePos = nodePosition(source)
        const targetPos = nodePosition(target)
        const start = worldToScreen(sourcePos[0], sourcePos[2])
        const end = worldToScreen(targetPos[0], targetPos[2])
        const control = worldToScreen(
          (sourcePos[0] + targetPos[0]) / 2 + edge.curveOffset[0],
          (sourcePos[2] + targetPos[2]) / 2 + edge.curveOffset[2],
        )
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
        const dimmed = !matchesSignal || !selectedRelated
        const radius = NODE_RADIUS * view.scale
        ctx.globalAlpha = dimmed ? 0.28 : 1
        const nodeColor = hexOr(node.color, '#69BFE0')
        const lowContrast = colorDistance(nodeColor, background) < 48
        ctx.fillStyle = nodeColor
        ctx.strokeStyle = selectedIds.includes(node.id)
          ? '#EDE6D9'
          : lowContrast
            ? nodeLabelColor
            : 'rgba(237,230,217,0.45)'
        ctx.lineWidth = selectedIds.includes(node.id) || lowContrast ? 2 : 1
        drawNodeShape(ctx, node.shape, point.x, point.y, radius)
        if (alertRef.current && nodeShowsAlert(node, alertSourceRef.current, alertTargetRef.current)) {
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
        ctx.fillText(node.label, point.x, point.y + radius + 8)
        ctx.globalAlpha = dimmed ? 0.2 : 0.72
        ctx.font = `${Math.max(7, labelSize - 1)}px "JetBrains Mono", ui-monospace, monospace`
        ctx.fillText(node.subtitle, point.x, point.y + radius + 8 + labelSize + 2)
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
      draw(ts / 1000)
    }

    const pickNode = (clientX: number, clientY: number): string | null => {
      const rect = canvas.getBoundingClientRect()
      const x = clientX - rect.left
      const y = clientY - rect.top
      for (const node of [...nodesRef.current].reverse()) {
        const position = nodePosition(node)
        const point = worldToScreen(position[0], position[2])
        const radius = NODE_RADIUS * view.scale
        if ((x - point.x) ** 2 + (y - point.y) ** 2 <= (radius + 6) ** 2) return node.id
      }
      return null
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
      if (event.button === 1) return
      canvas.setPointerCapture(event.pointerId)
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

      if (event.altKey || event.button === 2) {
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
      if (labelDrag) {
        const grab = screenToWorld(event.clientX, event.clientY)
        const next = clampLabelPosition([
          labelDrag.origin[0] + (grab.x - labelDrag.grabX),
          labelDrag.origin[1],
          labelDrag.origin[2] + (grab.z - labelDrag.grabZ),
        ])
        liveLabels.current[labelDrag.id] = next
        if (Math.hypot(grab.x - labelDrag.grabX, grab.z - labelDrag.grabZ) > 0.04) labelDrag.moved = true
        return
      }
      if (nodeDrag) {
        const grab = screenToWorld(event.clientX, event.clientY)
        const dx = grab.x - nodeDrag.grabX
        const dz = grab.z - nodeDrag.grabZ
        for (const id of nodeDrag.ids) {
          const origin = nodeDrag.origins[id]
          if (!origin) continue
          liveNodes.current[id] = clampNodePosition([origin[0] + dx, origin[1], origin[2] + dz])
        }
        if (Math.hypot(dx, dz) > 0.04) nodeDrag.moved = true
        return
      }
      if (panning) {
        view.panX -= (event.clientX - panLastX) / view.scale
        view.panZ -= (event.clientY - panLastY) / view.scale
        panLastX = event.clientX
        panLastY = event.clientY
        return
      }
      if (marquee) {
        marquee.currentX = event.clientX
        marquee.currentY = event.clientY
        if (Math.hypot(marquee.currentX - marquee.startX, marquee.currentY - marquee.startY) > 4) {
          marquee.moved = true
          drawMarquee(marquee)
        }
      }
    }

    const onPointerUp = () => {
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
      panning = false
      canvas.style.cursor = 'grab'
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const before = screenToWorld(event.clientX, event.clientY)
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * (event.deltaY > 0 ? 0.92 : 1.08)))
      view.scale = next
      const after = screenToWorld(event.clientX, event.clientY)
      view.panX += before.x - after.x
      view.panZ += before.z - after.z
    }

    const onContextMenu = (event: Event) => event.preventDefault()

    const observer = new ResizeObserver(resize)
    observer.observe(container)
    resize()
    rebuildPackets()
    canvas.style.cursor = 'grab'
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('contextmenu', onContextMenu)
    frameId = window.requestAnimationFrame(animate)

    const unsubscribe = usePipelineStore.subscribe((state, previous) => {
      if (
        state.edges !== previous.edges ||
        state.trafficMode !== previous.trafficMode ||
        state.alertActive !== previous.alertActive ||
        state.alertSourceId !== previous.alertSourceId ||
        state.alertTargetId !== previous.alertTargetId
      ) {
        rebuildPackets()
      }
    })

    return () => {
      disposed = true
      window.cancelAnimationFrame(frameId)
      observer.disconnect()
      unsubscribe()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('contextmenu', onContextMenu)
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
