import {
  DEFAULT_LINE_STYLE,
  DEFAULT_LINE_WIDTH,
  DEFAULT_PACKET_SHAPE,
  DEFAULT_PACKET_SIZE,
  clampLineWidth,
  clampPacketSize,
  clampPacketSpeed,
} from './constants'
import { normalizeEdgeGeometry } from './edgeGeometry'
import { isEdgeKind, normalizeFailoverFields } from './failover'
import { normalizeNodes } from './nodeFailover'
import {
  LINE_STYLES,
  PACKET_SHAPES,
  type EdgeConfig,
  type LineStyle,
  type PacketShape,
} from '../types/pipeline'

export function isLineStyle(value: unknown): value is LineStyle {
  return typeof value === 'string' && (LINE_STYLES as readonly string[]).includes(value)
}

export function isPacketShape(value: unknown): value is PacketShape {
  return typeof value === 'string' && (PACKET_SHAPES as readonly string[]).includes(value)
}

export function edgeLineWidth(edge: Pick<EdgeConfig, 'lineWidth'>): number {
  return clampLineWidth(edge.lineWidth ?? DEFAULT_LINE_WIDTH)
}

export function edgeLineStyle(edge: Pick<EdgeConfig, 'lineStyle'>): LineStyle {
  return isLineStyle(edge.lineStyle) ? edge.lineStyle : DEFAULT_LINE_STYLE
}

export function edgePacketSize(edge: Pick<EdgeConfig, 'packetSize'>): number {
  return clampPacketSize(edge.packetSize ?? DEFAULT_PACKET_SIZE)
}

export function edgePacketShape(edge: Pick<EdgeConfig, 'packetShape'>): PacketShape {
  return isPacketShape(edge.packetShape) ? edge.packetShape : DEFAULT_PACKET_SHAPE
}

export function normalizeEdge(edge: EdgeConfig): EdgeConfig {
  return normalizeEdgeGeometry({
    ...edge,
    lineWidth: edgeLineWidth(edge),
    lineStyle: edgeLineStyle(edge),
    packetSize: edgePacketSize(edge),
    packetShape: edgePacketShape(edge),
    packetSpeed: clampPacketSpeed(edge.packetSpeed),
  })
}

export function normalizeEdges(edges: EdgeConfig[]): EdgeConfig[] {
  const normalized = edges.map(normalizeEdge)
  return normalized.map((edge) => normalizeFailoverFields(edge, normalized))
}

export { isEdgeKind, normalizeNodes }
