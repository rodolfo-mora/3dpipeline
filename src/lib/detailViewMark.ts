export const DETAIL_VIEW_MARK_COLOR = '#69BFE0'
export const DETAIL_VIEW_MARK_FILL = '#0B1A1E'

export function detailViewMarkSize(radius: number): number {
  return Math.max(11, radius * 0.78)
}

export function detailViewMarkCenter(x: number, y: number, radius: number): { x: number; y: number } {
  return {
    x: x + radius * 0.78,
    y: y - radius * 0.78,
  }
}

export function paintDetailViewMark(ctx: CanvasRenderingContext2D, size = 64): void {
  const inset = size * 0.08
  const radius = size * 0.18
  ctx.clearRect(0, 0, size, size)
  ctx.beginPath()
  ctx.roundRect(inset, inset, size - inset * 2, size - inset * 2, radius)
  ctx.fillStyle = DETAIL_VIEW_MARK_FILL
  ctx.fill()
  ctx.lineWidth = Math.max(2, size * 0.08)
  ctx.strokeStyle = DETAIL_VIEW_MARK_COLOR
  ctx.stroke()

  const outer = size * 0.28
  const inner = size * 0.16
  ctx.lineWidth = Math.max(1.5, size * 0.06)
  ctx.strokeRect(size / 2 - outer, size / 2 - outer, outer * 2, outer * 2)
  ctx.strokeRect(size / 2 - inner, size / 2 - inner, inner * 2, inner * 2)
}

export function drawDetailViewMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
): void {
  const size = detailViewMarkSize(radius)
  const center = detailViewMarkCenter(x, y, radius)
  ctx.save()
  ctx.translate(center.x, center.y)
  ctx.scale(size / 64, size / 64)
  ctx.translate(-32, -32)
  paintDetailViewMark(ctx, 64)
  ctx.restore()
}

export function detailViewMarkHits(
  x: number,
  y: number,
  nodeX: number,
  nodeY: number,
  radius: number,
): boolean {
  const size = detailViewMarkSize(radius)
  const center = detailViewMarkCenter(nodeX, nodeY, radius)
  return Math.hypot(x - center.x, y - center.y) <= size * 0.62
}

export function detailViewMarkSvg(x: number, y: number, size = 8): string {
  const half = size / 2
  const outer = size * 0.22
  const inner = size * 0.12
  return `<g data-detail-view-mark="true">
    <rect x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" rx="1.6" fill="${DETAIL_VIEW_MARK_FILL}" stroke="${DETAIL_VIEW_MARK_COLOR}" stroke-width="1.2" />
    <rect x="${(x - outer).toFixed(1)}" y="${(y - outer).toFixed(1)}" width="${(outer * 2).toFixed(1)}" height="${(outer * 2).toFixed(1)}" fill="none" stroke="${DETAIL_VIEW_MARK_COLOR}" stroke-width="1" />
    <rect x="${(x - inner).toFixed(1)}" y="${(y - inner).toFixed(1)}" width="${(inner * 2).toFixed(1)}" height="${(inner * 2).toFixed(1)}" fill="none" stroke="${DETAIL_VIEW_MARK_COLOR}" stroke-width="1" />
  </g>`
}
