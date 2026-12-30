import type { NodeShape } from '../types/pipeline'

type Plot = (x: number, y: number) => readonly [number, number]

const SHAPE_EXTENT: Record<NodeShape, number> = {
  box: 0.72,
  cylinder: 0.62,
  octahedron: 0.78,
  icosahedron: 0.8,
  sphere: 0.7,
  torus: 0.78,
  cone: 0.7,
  layers: 0.64,
  sunburst: 0.84,
  beacon: 0.98,
  helm: 0.82,
  penguin: 0.78,
  flame: 0.92,
  db: 0.62,
  cloud: 0.7,
  agent: 0.8,
  stream: 0.78,
  proxy: 0.96,
}

const SHAPE_OFFSET: Partial<Record<NodeShape, readonly [number, number]>> = {
  layers: [0, 0.07],
  beacon: [0.02, -0.02],
  penguin: [-0.04, 0.02],
  flame: [0, 0.14],
  cloud: [0.02, 0.18],
  agent: [0, 0.08],
}

function plotter(x: number, y: number, scale: number, offsetX: number, offsetY: number): Plot {
  return (px, py) => [x + (px - offsetX) * scale, y - (py - offsetY) * scale]
}

function move(path: Path2D, plot: Plot, x: number, y: number): void {
  const [sx, sy] = plot(x, y)
  path.moveTo(sx, sy)
}

function line(path: Path2D, plot: Plot, x: number, y: number): void {
  const [sx, sy] = plot(x, y)
  path.lineTo(sx, sy)
}

function quad(path: Path2D, plot: Plot, cx: number, cy: number, x: number, y: number): void {
  const [scx, scy] = plot(cx, cy)
  const [sx, sy] = plot(x, y)
  path.quadraticCurveTo(scx, scy, sx, sy)
}

function sampleArc(
  cx: number,
  cy: number,
  radius: number,
  start: number,
  end: number,
  clockwise: boolean,
  steps = 36,
): Array<readonly [number, number]> {
  let delta = end - start
  if (clockwise) {
    while (delta > 0) delta -= Math.PI * 2
  } else {
    while (delta < 0) delta += Math.PI * 2
  }
  if (Math.abs(delta) < 1e-6) delta = clockwise ? -Math.PI * 2 : Math.PI * 2
  const points: Array<readonly [number, number]> = []
  for (let index = 0; index <= steps; index += 1) {
    const angle = start + (delta * index) / steps
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius])
  }
  return points
}

function arc(
  path: Path2D,
  plot: Plot,
  cx: number,
  cy: number,
  radius: number,
  start: number,
  end: number,
  clockwise: boolean,
): void {
  const points = sampleArc(cx, cy, radius, start, end, clockwise)
  points.forEach(([px, py], index) => {
    if (index === 0) move(path, plot, px, py)
    else line(path, plot, px, py)
  })
}

function circle(path: Path2D, plot: Plot, cx: number, cy: number, radius: number, clockwise = false): void {
  arc(path, plot, cx, cy, radius, 0, Math.PI * 2, clockwise)
  path.closePath()
}

function roundedRect(path: Path2D, plot: Plot, width: number, height: number, radius: number): void {
  const left = -width / 2
  const bottom = -height / 2
  const right = width / 2
  const top = height / 2
  const corner = Math.min(radius, width / 2, height / 2)
  move(path, plot, left + corner, bottom)
  line(path, plot, right - corner, bottom)
  quad(path, plot, right, bottom, right, bottom + corner)
  line(path, plot, right, top - corner)
  quad(path, plot, right, top, right - corner, top)
  line(path, plot, left + corner, top)
  quad(path, plot, left, top, left, top - corner)
  line(path, plot, left, bottom + corner)
  quad(path, plot, left, bottom, left + corner, bottom)
  path.closePath()
}

function rotated(plot: Plot, cx: number, cy: number, rotation: number): Plot {
  const cosine = Math.cos(rotation)
  const sine = Math.sin(rotation)
  return (x, y) => plot(cx + x * cosine - y * sine, cy + x * sine + y * cosine)
}

function paint(ctx: CanvasRenderingContext2D, path: Path2D): void {
  ctx.fill(path, 'evenodd')
  ctx.stroke(path)
}

function polygon(path: Path2D, plot: Plot, sides: number, radius: number, start = -Math.PI / 2): void {
  for (let index = 0; index < sides; index += 1) {
    const angle = start + (index * Math.PI * 2) / sides
    const px = Math.cos(angle) * radius
    const py = Math.sin(angle) * radius
    if (index === 0) move(path, plot, px, py)
    else line(path, plot, px, py)
  }
  path.closePath()
}

function drawBox(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const path = new Path2D()
  const half = 0.48
  move(path, plot, -half, -half)
  line(path, plot, half, -half)
  line(path, plot, half, half)
  line(path, plot, -half, half)
  path.closePath()
  paint(ctx, path)
}

function drawCylinder(ctx: CanvasRenderingContext2D, plot: Plot, radius: number, height: number): void {
  const path = new Path2D()
  const top = height / 2
  const bottom = -height / 2
  const cap = radius * 0.34
  move(path, plot, -radius, top)
  for (const [px, py] of sampleArc(0, top, radius, Math.PI, 0, true, 24)) line(path, plot, px, py)
  line(path, plot, radius, bottom)
  for (const [px, py] of sampleArc(0, bottom, radius, 0, Math.PI, true, 24)) line(path, plot, px, py)
  path.closePath()
  paint(ctx, path)

  const lid = new Path2D()
  for (const [index, [px, py]] of sampleArc(0, top, radius, 0, Math.PI * 2, false, 32).entries()) {
    const ey = top + (py - top) * (cap / radius)
    if (index === 0) move(lid, plot, px, ey)
    else line(lid, plot, px, ey)
  }
  lid.closePath()
  ctx.stroke(lid)
}

function drawOctahedron(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const path = new Path2D()
  move(path, plot, 0, 0.74)
  line(path, plot, 0.74, 0)
  line(path, plot, 0, -0.74)
  line(path, plot, -0.74, 0)
  path.closePath()
  paint(ctx, path)
  const facets = new Path2D()
  move(facets, plot, 0, 0.74)
  line(facets, plot, 0, -0.74)
  move(facets, plot, -0.74, 0)
  line(facets, plot, 0.74, 0)
  ctx.stroke(facets)
}

function drawIcosahedron(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const path = new Path2D()
  polygon(path, plot, 6, 0.76)
  paint(ctx, path)
  const facets = new Path2D()
  move(facets, plot, 0, 0.76)
  line(facets, plot, 0, -0.28)
  move(facets, plot, -0.66, 0.38)
  line(facets, plot, 0, -0.28)
  line(facets, plot, 0.66, 0.38)
  move(facets, plot, -0.66, -0.38)
  line(facets, plot, 0, -0.28)
  line(facets, plot, 0.66, -0.38)
  ctx.stroke(facets)
}

function drawSphere(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const path = new Path2D()
  circle(path, plot, 0, 0, 0.68)
  paint(ctx, path)
}

function drawTorus(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const path = new Path2D()
  circle(path, plot, 0, 0, 0.76)
  circle(path, plot, 0, 0, 0.36, true)
  paint(ctx, path)
}

function drawCone(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const path = new Path2D()
  move(path, plot, 0, 0.62)
  line(path, plot, 0.66, -0.5)
  for (const [px, py] of sampleArc(0, -0.5, 0.66, 0, Math.PI, true, 20)) line(path, plot, px, py)
  path.closePath()
  paint(ctx, path)
}

function drawLayers(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const top = new Path2D()
  move(top, plot, -0.41, 0.58)
  line(top, plot, 0.41, 0.58)
  quad(top, plot, 0.54, 0.58, 0.54, 0.45)
  line(top, plot, 0.11, 0.2)
  quad(top, plot, 0, 0.12, -0.11, 0.2)
  line(top, plot, -0.54, 0.45)
  quad(top, plot, -0.54, 0.58, -0.41, 0.58)
  top.closePath()
  paint(ctx, top)

  for (const topY of [0.2, -0.16]) {
    const band = new Path2D()
    const bottomY = topY - 0.28
    const innerTopY = topY - 0.17
    const innerBottomY = bottomY + 0.17
    move(band, plot, -0.54, topY)
    line(band, plot, -0.1, bottomY + 0.07)
    quad(band, plot, 0, bottomY, 0.1, bottomY + 0.07)
    line(band, plot, 0.54, topY)
    quad(band, plot, 0.61, topY, 0.61, topY - 0.07)
    line(band, plot, 0.61, innerTopY + 0.07)
    quad(band, plot, 0.61, innerTopY, 0.54, innerTopY)
    line(band, plot, 0.1, innerBottomY + 0.06)
    quad(band, plot, 0, innerBottomY, -0.1, innerBottomY + 0.06)
    line(band, plot, -0.54, innerTopY)
    quad(band, plot, -0.61, innerTopY, -0.61, innerTopY + 0.07)
    line(band, plot, -0.61, topY - 0.07)
    quad(band, plot, -0.61, topY, -0.54, topY)
    band.closePath()
    paint(ctx, band)
  }
}

function drawSunburst(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const petals = 9
  const peakRadius = 0.82
  const valleyRadius = 0.56
  const startAngle = -Math.PI / 2
  const step = (Math.PI * 2) / petals
  const ring = new Path2D()
  const first = [Math.cos(startAngle) * valleyRadius, Math.sin(startAngle) * valleyRadius] as const
  move(ring, plot, first[0], first[1])
  for (let index = 0; index < petals; index += 1) {
    const valleyAngle = startAngle + index * step
    const peakAngle = valleyAngle + step * 0.5
    const nextValleyAngle = valleyAngle + step
    const riseAngle = peakAngle - step * 0.18
    const fallAngle = peakAngle + step * 0.18
    quad(
      ring,
      plot,
      Math.cos(riseAngle) * peakRadius * 0.9,
      Math.sin(riseAngle) * peakRadius * 0.9,
      Math.cos(peakAngle) * peakRadius,
      Math.sin(peakAngle) * peakRadius,
    )
    quad(
      ring,
      plot,
      Math.cos(fallAngle) * peakRadius * 0.9,
      Math.sin(fallAngle) * peakRadius * 0.9,
      Math.cos(nextValleyAngle) * valleyRadius,
      Math.sin(nextValleyAngle) * valleyRadius,
    )
  }
  ring.closePath()
  circle(ring, plot, 0, 0, 0.38, true)
  paint(ctx, ring)

  const samples = 56
  const centers: Array<readonly [number, number]> = []
  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples
    const angle = Math.PI * 0.2 + t * 1.42 * Math.PI * 2
    const radius = 0.045 + (0.28 - 0.045) * t
    centers.push([Math.cos(angle) * radius, Math.sin(angle) * radius])
  }
  const left: Array<readonly [number, number]> = []
  const right: Array<readonly [number, number]> = []
  for (let index = 0; index <= samples; index += 1) {
    const previous = centers[Math.max(index - 1, 0)]
    const next = centers[Math.min(index + 1, samples)]
    let tx = next[0] - previous[0]
    let ty = next[1] - previous[1]
    const length = Math.hypot(tx, ty) || 1
    tx /= length
    ty /= length
    const width = 0.048 * (0.62 + 0.38 * Math.sin((index / samples) * Math.PI))
    left.push([centers[index][0] - ty * width, centers[index][1] + tx * width])
    right.push([centers[index][0] + ty * width, centers[index][1] - tx * width])
  }
  const spiral = new Path2D()
  move(spiral, plot, left[0][0], left[0][1])
  for (let index = 1; index < left.length; index += 1) line(spiral, plot, left[index][0], left[index][1])
  for (let index = right.length - 1; index >= 0; index -= 1) line(spiral, plot, right[index][0], right[index][1])
  spiral.closePath()
  paint(ctx, spiral)
}

function drawBeacon(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const axis = Math.PI / 4.35
  const alongX = Math.cos(axis)
  const alongY = Math.sin(axis)
  const sideX = -alongY
  const sideY = alongX
  const place = (distance: number, side = 0) => ({
    x: alongX * distance + sideX * side,
    y: alongY * distance + sideY * side,
  })

  const footAt = place(-0.72)
  const footPlot = rotated(plot, footAt.x, footAt.y, axis)
  const foot = new Path2D()
  move(foot, footPlot, 0.1, 0.08)
  line(foot, footPlot, -0.02, 0.08)
  quad(foot, footPlot, -0.1, 0.08, -0.1, 0)
  line(foot, footPlot, -0.1, -0.02)
  quad(foot, footPlot, -0.1, -0.1, -0.02, -0.1)
  line(foot, footPlot, 0.02, -0.1)
  line(foot, footPlot, 0.02, -0.16)
  quad(foot, footPlot, 0.02, -0.22, 0.08, -0.22)
  line(foot, footPlot, 0.14, -0.22)
  quad(foot, footPlot, 0.2, -0.22, 0.2, -0.16)
  line(foot, footPlot, 0.2, -0.04)
  line(foot, footPlot, 0.1, -0.04)
  foot.closePath()
  paint(ctx, foot)

  const lowerAt = place(-0.3)
  const lower = new Path2D()
  roundedRect(lower, rotated(plot, lowerAt.x, lowerAt.y, axis), 0.34, 0.3, 0.07)
  paint(ctx, lower)

  const ringAt = place(0, -0.38)
  const ring = new Path2D()
  circle(ring, plot, ringAt.x, ringAt.y, 0.19)
  circle(ring, plot, ringAt.x, ringAt.y, 0.095, true)
  paint(ctx, ring)

  const upperAt = place(0.24)
  const upper = new Path2D()
  roundedRect(upper, rotated(plot, upperAt.x, upperAt.y, axis), 0.4, 0.32, 0.08)
  paint(ctx, upper)

  const barAt = place(0.7)
  const bar = new Path2D()
  roundedRect(bar, rotated(plot, barAt.x, barAt.y, axis), 0.5, 0.18, 0.08)
  paint(ctx, bar)
}

function drawHelm(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const outer = new Path2D()
  circle(outer, plot, 0, 0, 0.58)
  circle(outer, plot, 0, 0, 0.46, true)
  paint(ctx, outer)

  const hub = new Path2D()
  circle(hub, plot, 0, 0, 0.22)
  circle(hub, plot, 0, 0, 0.09, true)
  paint(ctx, hub)

  for (let index = 0; index < 6; index += 1) {
    const angle = Math.PI / 2 + (index / 6) * Math.PI * 2
    const spoke = new Path2D()
    roundedRect(spoke, rotated(plot, Math.cos(angle) * 0.34, Math.sin(angle) * 0.34, angle), 0.4, 0.08, 0.035)
    paint(ctx, spoke)
    const handle = new Path2D()
    roundedRect(handle, rotated(plot, Math.cos(angle) * 0.68, Math.sin(angle) * 0.68, angle), 0.22, 0.07, 0.035)
    paint(ctx, handle)
  }
}

function drawPenguin(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const body = new Path2D()
  move(body, plot, -0.02, 0.72)
  quad(body, plot, 0.22, 0.7, 0.26, 0.5)
  quad(body, plot, 0.28, 0.4, 0.18, 0.34)
  quad(body, plot, 0.38, 0.33, 0.48, 0.28)
  quad(body, plot, 0.38, 0.22, 0.18, 0.24)
  quad(body, plot, 0.3, 0.08, 0.28, -0.16)
  quad(body, plot, 0.28, -0.34, 0.18, -0.42)
  quad(body, plot, 0.34, -0.46, 0.32, -0.58)
  quad(body, plot, 0.2, -0.68, 0.08, -0.56)
  quad(body, plot, 0.02, -0.48, -0.04, -0.5)
  quad(body, plot, -0.1, -0.46, -0.16, -0.58)
  quad(body, plot, -0.3, -0.68, -0.38, -0.56)
  quad(body, plot, -0.38, -0.46, -0.24, -0.4)
  quad(body, plot, -0.32, -0.18, -0.28, 0.12)
  quad(body, plot, -0.3, 0.32, -0.24, 0.46)
  quad(body, plot, -0.28, 0.66, -0.02, 0.72)
  body.closePath()
  circle(body, plot, 0.06, 0.5, 0.05, true)
  paint(ctx, body)

  const flipperPlot = rotated(plot, -0.34, -0.12, -0.35)
  const flipper = new Path2D()
  move(flipper, flipperPlot, 0.1, 0.08)
  quad(flipper, flipperPlot, -0.02, 0.12, -0.16, 0.02)
  quad(flipper, flipperPlot, -0.22, -0.1, -0.12, -0.18)
  quad(flipper, flipperPlot, 0.02, -0.16, 0.1, -0.04)
  quad(flipper, flipperPlot, 0.14, 0.02, 0.1, 0.08)
  flipper.closePath()
  paint(ctx, flipper)
}

function drawFlame(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const flamePlot = rotated(plot, 0, 0.16, 0)
  const flame = new Path2D()
  move(flame, flamePlot, -0.28, 0.02)
  quad(flame, flamePlot, -0.4, 0.24, -0.3, 0.5)
  quad(flame, flamePlot, -0.22, 0.7, -0.18, 0.56)
  quad(flame, flamePlot, -0.14, 0.36, -0.06, 0.46)
  quad(flame, flamePlot, -0.02, 0.86, 0.04, 0.78)
  quad(flame, flamePlot, 0.1, 0.52, 0.08, 0.38)
  quad(flame, flamePlot, 0.16, 0.56, 0.26, 0.64)
  quad(flame, flamePlot, 0.38, 0.42, 0.3, 0.18)
  quad(flame, flamePlot, 0.28, 0.06, 0.24, 0.02)
  flame.closePath()
  paint(ctx, flame)

  const bowlPlot = rotated(plot, 0, -0.02, 0)
  const bowl = new Path2D()
  move(bowl, bowlPlot, -0.4, 0.02)
  line(bowl, bowlPlot, -0.3, -0.12)
  quad(bowl, bowlPlot, 0, -0.2, 0.3, -0.12)
  line(bowl, bowlPlot, 0.4, 0.02)
  quad(bowl, bowlPlot, 0.22, -0.02, 0, -0.04)
  quad(bowl, bowlPlot, -0.22, -0.02, -0.4, 0.02)
  bowl.closePath()
  paint(ctx, bowl)

  const bar = new Path2D()
  roundedRect(bar, rotated(plot, 0, -0.3, 0), 0.52, 0.1, 0.02)
  paint(ctx, bar)

  const footPlot = rotated(plot, 0, -0.48, 0)
  const foot = new Path2D()
  move(foot, footPlot, -0.2, 0.02)
  quad(foot, footPlot, -0.2, -0.2, 0, -0.22)
  quad(foot, footPlot, 0.2, -0.2, 0.2, 0.02)
  foot.closePath()
  paint(ctx, foot)
}

function drawDatabase(ctx: CanvasRenderingContext2D, plot: Plot): void {
  drawCylinder(ctx, plot, 0.48, 0.96)
  for (const bandY of [0.18, -0.16]) {
    const band = new Path2D()
    for (const [index, [px, py]] of sampleArc(0, bandY, 0.48, Math.PI, 0, true, 24).entries()) {
      const ey = bandY + (py - bandY) * 0.34
      if (index === 0) move(band, plot, px, ey)
      else line(band, plot, px, ey)
    }
    ctx.stroke(band)
  }
}

function drawCloud(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const path = new Path2D()
  move(path, plot, -0.5, -0.16)
  quad(path, plot, -0.62, -0.16, -0.62, -0.02)
  quad(path, plot, -0.62, 0.16, -0.42, 0.2)
  quad(path, plot, -0.4, 0.42, -0.16, 0.44)
  quad(path, plot, 0.02, 0.58, 0.22, 0.42)
  quad(path, plot, 0.46, 0.44, 0.52, 0.22)
  quad(path, plot, 0.66, 0.16, 0.62, -0.02)
  quad(path, plot, 0.6, -0.18, 0.42, -0.18)
  line(path, plot, -0.5, -0.16)
  path.closePath()
  paint(ctx, path)
}

const STREAM_HUB = { x: -0.16, y: 0 }
const STREAM_SATELLITES = [
  { x: -0.16, y: 0.58 },
  { x: -0.16, y: -0.58 },
  { x: 0.34, y: 0.27 },
  { x: 0.34, y: -0.27 },
] as const
const STREAM_HUB_OUTER = 0.27
const STREAM_HUB_INNER = 0.125
const STREAM_SAT_OUTER = 0.155
const STREAM_SAT_INNER = 0.072
const STREAM_STEM = 0.068

function drawRing(
  ctx: CanvasRenderingContext2D,
  plot: Plot,
  cx: number,
  cy: number,
  outer: number,
  inner: number,
): void {
  const path = new Path2D()
  circle(path, plot, cx, cy, outer)
  circle(path, plot, cx, cy, inner, true)
  paint(ctx, path)
}

function drawStream(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const left = STREAM_HUB.x - STREAM_HUB_OUTER
  const right = Math.max(...STREAM_SATELLITES.map((satellite) => satellite.x + STREAM_SAT_OUTER))
  const top = Math.max(...STREAM_SATELLITES.map((satellite) => satellite.y + STREAM_SAT_OUTER))
  const bottom = Math.min(...STREAM_SATELLITES.map((satellite) => satellite.y - STREAM_SAT_OUTER))
  const centered = plotterFrom(plot, (left + right) / 2, (top + bottom) / 2)

  drawRing(ctx, centered, STREAM_HUB.x, STREAM_HUB.y, STREAM_HUB_OUTER, STREAM_HUB_INNER)

  for (const satellite of STREAM_SATELLITES) {
    const dx = satellite.x - STREAM_HUB.x
    const dy = satellite.y - STREAM_HUB.y
    const distance = Math.hypot(dx, dy)
    const angle = Math.atan2(dy, dx)
    const start = STREAM_HUB_OUTER - STREAM_STEM * 0.45
    const end = distance - STREAM_SAT_OUTER + STREAM_STEM * 0.45
    const length = Math.max(0.08, end - start)
    const mid = (start + end) / 2
    const stem = new Path2D()
    roundedRect(
      stem,
      rotated(centered, STREAM_HUB.x + Math.cos(angle) * mid, STREAM_HUB.y + Math.sin(angle) * mid, angle),
      length,
      STREAM_STEM,
      STREAM_STEM * 0.35,
    )
    paint(ctx, stem)
    drawRing(ctx, centered, satellite.x, satellite.y, STREAM_SAT_OUTER, STREAM_SAT_INNER)
  }
}

function plotterFrom(plot: Plot, offsetX: number, offsetY: number): Plot {
  return (x, y) => plot(x - offsetX, y - offsetY)
}

function drawProxyArrow(ctx: CanvasRenderingContext2D, plot: Plot, x: number): void {
  const arrowPlot = rotated(plot, x, 0, 0)
  const path = new Path2D()
  move(path, arrowPlot, -0.2, 0.12)
  line(path, arrowPlot, 0.04, 0.12)
  line(path, arrowPlot, 0.04, 0.26)
  line(path, arrowPlot, 0.26, 0)
  line(path, arrowPlot, 0.04, -0.26)
  line(path, arrowPlot, 0.04, -0.12)
  line(path, arrowPlot, -0.2, -0.12)
  path.closePath()
  paint(ctx, path)
}

function drawProxy(ctx: CanvasRenderingContext2D, plot: Plot): void {
  drawProxyArrow(ctx, plot, -0.58)
  const body = new Path2D()
  roundedRect(body, rotated(plot, 0, 0, 0), 0.62, 0.7, 0.12)
  move(body, plot, 0, 0.2)
  line(body, plot, 0.16, 0)
  line(body, plot, 0, -0.2)
  line(body, plot, -0.16, 0)
  body.closePath()
  paint(ctx, body)
  drawProxyArrow(ctx, plot, 0.58)
}

function drawAgent(ctx: CanvasRenderingContext2D, plot: Plot): void {
  const head = new Path2D()
  roundedRect(head, rotated(plot, 0, 0.16, 0), 0.68, 0.52, 0.14)
  circle(head, rotated(plot, 0, 0.16, 0), -0.14, 0.04, 0.07, true)
  circle(head, rotated(plot, 0, 0.16, 0), 0.14, 0.04, 0.07, true)
  paint(ctx, head)

  const bodyPlot = rotated(plot, 0, -0.28, 0)
  const body = new Path2D()
  move(body, bodyPlot, -0.18, 0.16)
  line(body, bodyPlot, 0.18, 0.16)
  quad(body, bodyPlot, 0.4, 0.14, 0.42, -0.04)
  line(body, bodyPlot, 0.36, -0.28)
  quad(body, bodyPlot, 0.32, -0.36, 0.18, -0.36)
  line(body, bodyPlot, -0.18, -0.36)
  quad(body, bodyPlot, -0.32, -0.36, -0.36, -0.28)
  line(body, bodyPlot, -0.42, -0.04)
  quad(body, bodyPlot, -0.4, 0.14, -0.18, 0.16)
  body.closePath()
  paint(ctx, body)

  const neck = new Path2D()
  roundedRect(neck, rotated(plot, 0, 0.52, 0), 0.08, 0.2, 0.03)
  paint(ctx, neck)

  const tip = new Path2D()
  circle(tip, plot, 0, 0.68, 0.09)
  paint(ctx, tip)
}

export function drawNodeSilhouette(
  ctx: CanvasRenderingContext2D,
  shape: NodeShape,
  x: number,
  y: number,
  radius: number,
): void {
  const scale = radius / SHAPE_EXTENT[shape]
  const offset = SHAPE_OFFSET[shape] ?? [0, 0]
  const plot = plotter(x, y, scale, offset[0], offset[1])
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  switch (shape) {
    case 'box':
      drawBox(ctx, plot)
      return
    case 'cylinder':
      drawCylinder(ctx, plot, 0.5, 1.02)
      return
    case 'octahedron':
      drawOctahedron(ctx, plot)
      return
    case 'icosahedron':
      drawIcosahedron(ctx, plot)
      return
    case 'sphere':
      drawSphere(ctx, plot)
      return
    case 'torus':
      drawTorus(ctx, plot)
      return
    case 'cone':
      drawCone(ctx, plot)
      return
    case 'layers':
      drawLayers(ctx, plot)
      return
    case 'sunburst':
      drawSunburst(ctx, plot)
      return
    case 'beacon':
      drawBeacon(ctx, plot)
      return
    case 'helm':
      drawHelm(ctx, plot)
      return
    case 'penguin':
      drawPenguin(ctx, plot)
      return
    case 'flame':
      drawFlame(ctx, plot)
      return
    case 'db':
      drawDatabase(ctx, plot)
      return
    case 'cloud':
      drawCloud(ctx, plot)
      return
    case 'agent':
      drawAgent(ctx, plot)
      return
    case 'stream':
      drawStream(ctx, plot)
      return
    case 'proxy':
      drawProxy(ctx, plot)
  }
}
