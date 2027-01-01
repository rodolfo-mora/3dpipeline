export const DETAIL_VIEW_MARK_COLOR = '#69BFE0'
export const DETAIL_VIEW_MARK_FILL = '#0B1A1E'
export const DETAIL_VIEW_MARK_HINT = 'Double-click to open the detailed view'
const DETAIL_VIEW_MARK_HINT_DELAY_MS = 300

export interface DetailViewMarkHint {
  follow: (hovering: boolean, clientX: number, clientY: number) => void
  hide: () => void
  dispose: () => void
}

export function attachDetailViewMarkHint(container: HTMLElement): DetailViewMarkHint {
  const el = document.createElement('div')
  el.setAttribute('role', 'tooltip')
  el.setAttribute('data-detail-view-hint', 'true')
  el.className =
    'pointer-events-none absolute z-40 hidden w-max max-w-[220px] rounded-[5px] border border-[var(--theme-border)] bg-[var(--theme-surface)] px-2 py-1 text-center font-mono text-[10px] leading-snug text-[var(--theme-text)] shadow-xl'
  el.textContent = DETAIL_VIEW_MARK_HINT
  container.appendChild(el)

  let timer: number | null = null
  let hovering = false
  let lastX = 0
  let lastY = 0

  const place = () => {
    const rect = container.getBoundingClientRect()
    const x = lastX - rect.left + 12
    const y = lastY - rect.top + 14
    const maxX = Math.max(8, rect.width - el.offsetWidth - 8)
    const maxY = Math.max(8, rect.height - el.offsetHeight - 8)
    el.style.left = `${Math.min(Math.max(8, x), maxX)}px`
    el.style.top = `${Math.min(Math.max(8, y), maxY)}px`
  }

  const hide = () => {
    hovering = false
    if (timer !== null) {
      window.clearTimeout(timer)
      timer = null
    }
    el.classList.add('hidden')
  }

  const follow = (nextHovering: boolean, clientX: number, clientY: number) => {
    lastX = clientX
    lastY = clientY
    if (!nextHovering) {
      hide()
      return
    }
    if (!hovering) {
      hovering = true
      timer = window.setTimeout(() => {
        timer = null
        if (!hovering) return
        el.classList.remove('hidden')
        place()
      }, DETAIL_VIEW_MARK_HINT_DELAY_MS)
      return
    }
    if (!el.classList.contains('hidden')) place()
  }

  const dispose = () => {
    hide()
    el.remove()
  }

  return { follow, hide, dispose }
}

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
