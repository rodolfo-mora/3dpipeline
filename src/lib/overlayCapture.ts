function elementOpacity(element: HTMLElement): number {
  const style = getComputedStyle(element)
  if (style.display === 'none' || style.visibility === 'hidden') return 0
  const opacity = Number.parseFloat(style.opacity)
  return Number.isFinite(opacity) ? opacity : 1
}

function labelText(element: HTMLElement, style: CSSStyleDeclaration): string {
  const text = element.textContent ?? ''
  if (style.textTransform === 'uppercase') return text.toUpperCase()
  if (style.textTransform === 'lowercase') return text.toLowerCase()
  return text
}

function drawLabelBox(
  ctx: CanvasRenderingContext2D,
  element: HTMLElement,
  canvasRect: DOMRect,
  opacity: number,
): void {
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const style = getComputedStyle(element)
  const x = rect.left - canvasRect.left
  const y = rect.top - canvasRect.top
  const radius = Math.min(rect.height / 2, Number.parseFloat(style.borderTopLeftRadius) || 0)
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.beginPath()
  ctx.roundRect(x, y, rect.width, rect.height, radius)
  ctx.fillStyle = style.backgroundColor
  ctx.fill()
  const borderWidth = Number.parseFloat(style.borderTopWidth) || 0
  if (borderWidth > 0) {
    ctx.lineWidth = borderWidth
    ctx.strokeStyle = style.borderTopColor
    ctx.stroke()
  }
  ctx.restore()
}

function drawLabelText(
  ctx: CanvasRenderingContext2D,
  element: HTMLElement,
  canvasRect: DOMRect,
  opacity: number,
): void {
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0 || opacity <= 0) return
  const style = getComputedStyle(element)
  const text = labelText(element, style)
  if (!text) return
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.fillStyle = style.color
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
  ctx.fillText(
    text,
    rect.left - canvasRect.left + rect.width / 2,
    rect.top - canvasRect.top + rect.height / 2,
  )
  ctx.restore()
}

export function paintSceneWithLabels(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  overlay: HTMLElement,
): void {
  const output = ctx.canvas
  if (output.width !== source.width || output.height !== source.height) {
    output.width = source.width
    output.height = source.height
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, output.width, output.height)
  ctx.drawImage(source, 0, 0, output.width, output.height)

  const canvasRect = source.getBoundingClientRect()
  const scaleX = source.width / Math.max(source.clientWidth, 1)
  const scaleY = source.height / Math.max(source.clientHeight, 1)
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0)

  overlay.querySelectorAll<HTMLElement>('[data-label-id]').forEach((label) => {
    const opacity = elementOpacity(label)
    if (opacity <= 0) return
    label.querySelectorAll<HTMLElement>(':scope > div').forEach((line) => {
      drawLabelText(ctx, line, canvasRect, opacity * elementOpacity(line))
    })
  })

  overlay.querySelectorAll<HTMLElement>('[data-group-label-id]').forEach((label) => {
    const opacity = elementOpacity(label)
    if (opacity <= 0) return
    drawLabelBox(ctx, label, canvasRect, opacity)
    const text = label.querySelector<HTMLElement>(':scope > div')
    if (text) drawLabelText(ctx, text, canvasRect, opacity * elementOpacity(text))
  })

  ctx.setTransform(1, 0, 0, 1, 0, 0)
}
