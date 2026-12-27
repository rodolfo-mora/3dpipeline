import { NODE_ICON_MARKUP } from './nodeIconData'
import type { NodeIcon } from '../types/pipeline'

const imageCache = new Map<string, HTMLImageElement>()

export function nodeIconSvg(icon: NodeIcon, color: string, size = 24): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${NODE_ICON_MARKUP[icon]}</svg>`
}

export function nodeIconImage(icon: NodeIcon, color: string): HTMLImageElement {
  const key = `${icon}:${color}`
  const cached = imageCache.get(key)
  if (cached) return cached
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(nodeIconSvg(icon, color, 64))}`
  imageCache.set(key, image)
  return image
}

export function drawNodeIcon(
  ctx: CanvasRenderingContext2D,
  icon: NodeIcon | undefined,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  if (!icon) return
  const image = nodeIconImage(icon, color)
  if (!image.complete || image.naturalWidth === 0) return
  const half = size / 2
  ctx.drawImage(image, x - half, y - half, size, size)
}
