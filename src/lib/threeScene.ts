import * as THREE from 'three'
import type { NodeShape, PacketShape } from '../types/pipeline'

const LAYERS_DEPTH = 0.36
const LAYERS_EXTRUDE: THREE.ExtrudeGeometryOptions = {
  depth: LAYERS_DEPTH,
  bevelEnabled: true,
  bevelThickness: 0.02,
  bevelSize: 0.016,
  bevelSegments: 3,
  curveSegments: 20,
}

function createTopPlateShape(): THREE.Shape {
  const shape = new THREE.Shape()
  const left = -0.54
  const right = 0.54
  const top = 0.58
  const radius = 0.13
  const tipY = 0.12

  shape.moveTo(left + radius, top)
  shape.lineTo(right - radius, top)
  shape.quadraticCurveTo(right, top, right, top - radius)
  shape.lineTo(0.11, tipY + 0.08)
  shape.quadraticCurveTo(0, tipY, -0.11, tipY + 0.08)
  shape.lineTo(left, top - radius)
  shape.quadraticCurveTo(left, top, left + radius, top)
  return shape
}

function createChevronBandShape(topY: number): THREE.Shape {
  const shape = new THREE.Shape()
  const halfWidth = 0.54
  const thickness = 0.17
  const drop = 0.28
  const cap = 0.07
  const bottomY = topY - drop
  const innerTopY = topY - thickness
  const innerBottomY = bottomY + thickness

  shape.moveTo(-halfWidth, topY)
  shape.lineTo(-0.1, bottomY + 0.07)
  shape.quadraticCurveTo(0, bottomY, 0.1, bottomY + 0.07)
  shape.lineTo(halfWidth, topY)
  shape.quadraticCurveTo(halfWidth + cap, topY, halfWidth + cap, topY - cap)
  shape.lineTo(halfWidth + cap, innerTopY + cap)
  shape.quadraticCurveTo(halfWidth + cap, innerTopY, halfWidth, innerTopY)
  shape.lineTo(0.1, innerBottomY + 0.06)
  shape.quadraticCurveTo(0, innerBottomY, -0.1, innerBottomY + 0.06)
  shape.lineTo(-halfWidth, innerTopY)
  shape.quadraticCurveTo(-halfWidth - cap, innerTopY, -halfWidth - cap, innerTopY + cap)
  shape.lineTo(-halfWidth - cap, topY - cap)
  shape.quadraticCurveTo(-halfWidth - cap, topY, -halfWidth, topY)
  return shape
}

function extrudeCentered(shape: THREE.Shape): THREE.ExtrudeGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, LAYERS_EXTRUDE)
  geometry.translate(0, 0, -LAYERS_DEPTH / 2)
  return geometry
}

function mergeNodeGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = new THREE.BufferGeometry()
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []

  for (const geometry of geometries) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry
    const position = source.getAttribute('position')
    const normal = source.getAttribute('normal')
    const uv = source.getAttribute('uv')

    for (let index = 0; index < position.count; index += 1) {
      positions.push(position.getX(index), position.getY(index), position.getZ(index))
      if (normal) normals.push(normal.getX(index), normal.getY(index), normal.getZ(index))
      if (uv) uvs.push(uv.getX(index), uv.getY(index))
    }

    if (source !== geometry) source.dispose()
    geometry.dispose()
  }

  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  if (normals.length > 0) merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  if (uvs.length > 0) merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}

function createLayersGeometry(): THREE.BufferGeometry {
  return mergeNodeGeometries([
    extrudeCentered(createTopPlateShape()),
    extrudeCentered(createChevronBandShape(0.2)),
    extrudeCentered(createChevronBandShape(-0.16)),
  ])
}

function polarPoint(radius: number, angle: number): THREE.Vector2 {
  return new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius)
}

function createSunburstShape(): THREE.Shape {
  const shape = new THREE.Shape()
  const petals = 9
  const peakRadius = 0.82
  const valleyRadius = 0.56
  const holeRadius = 0.38
  const startAngle = -Math.PI / 2
  const step = (Math.PI * 2) / petals

  const firstValley = polarPoint(valleyRadius, startAngle)
  shape.moveTo(firstValley.x, firstValley.y)

  for (let index = 0; index < petals; index += 1) {
    const valleyAngle = startAngle + index * step
    const peakAngle = valleyAngle + step * 0.5
    const nextValleyAngle = valleyAngle + step
    const rise = polarPoint(peakRadius * 0.9, peakAngle - step * 0.18)
    const peak = polarPoint(peakRadius, peakAngle)
    const fall = polarPoint(peakRadius * 0.9, peakAngle + step * 0.18)
    const valley = polarPoint(valleyRadius, nextValleyAngle)
    shape.quadraticCurveTo(rise.x, rise.y, peak.x, peak.y)
    shape.quadraticCurveTo(fall.x, fall.y, valley.x, valley.y)
  }

  const hole = new THREE.Path()
  hole.absarc(0, 0, holeRadius, 0, Math.PI * 2, true)
  shape.holes.push(hole)
  return shape
}

function createSpiralShape(): THREE.Shape {
  const samples = 56
  const turns = 1.42
  const startAngle = Math.PI * 0.2
  const innerRadius = 0.045
  const outerRadius = 0.28
  const halfWidth = 0.048
  const centers: THREE.Vector2[] = []

  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples
    const angle = startAngle + t * turns * Math.PI * 2
    const radius = innerRadius + (outerRadius - innerRadius) * t
    centers.push(polarPoint(radius, angle))
  }

  const left: THREE.Vector2[] = []
  const right: THREE.Vector2[] = []

  for (let index = 0; index <= samples; index += 1) {
    const previous = centers[Math.max(index - 1, 0)]
    const next = centers[Math.min(index + 1, samples)]
    const tangent = next.clone().sub(previous)
    if (tangent.lengthSq() === 0) tangent.set(1, 0)
    tangent.normalize()
    const normal = new THREE.Vector2(-tangent.y, tangent.x)
    const taper = 0.62 + 0.38 * Math.sin((index / samples) * Math.PI)
    const width = halfWidth * taper
    left.push(centers[index].clone().addScaledVector(normal, width))
    right.push(centers[index].clone().addScaledVector(normal, -width))
  }

  const shape = new THREE.Shape()
  shape.moveTo(left[0].x, left[0].y)
  for (let index = 1; index < left.length; index += 1) {
    shape.lineTo(left[index].x, left[index].y)
  }
  for (let index = right.length - 1; index >= 0; index -= 1) {
    shape.lineTo(right[index].x, right[index].y)
  }
  shape.closePath()
  return shape
}

function createSunburstGeometry(): THREE.BufferGeometry {
  const geometry = mergeNodeGeometries([
    extrudeCentered(createSunburstShape()),
    extrudeCentered(createSpiralShape()),
  ])
  geometry.computeBoundingBox()
  const center = new THREE.Vector3()
  geometry.boundingBox?.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape()
  const left = -width / 2
  const bottom = -height / 2
  const right = width / 2
  const top = height / 2
  const corner = Math.min(radius, width / 2, height / 2)

  shape.moveTo(left + corner, bottom)
  shape.lineTo(right - corner, bottom)
  shape.quadraticCurveTo(right, bottom, right, bottom + corner)
  shape.lineTo(right, top - corner)
  shape.quadraticCurveTo(right, top, right - corner, top)
  shape.lineTo(left + corner, top)
  shape.quadraticCurveTo(left, top, left, top - corner)
  shape.lineTo(left, bottom + corner)
  shape.quadraticCurveTo(left, bottom, left + corner, bottom)
  return shape
}

function createRingShape(outerRadius: number, innerRadius: number): THREE.Shape {
  const shape = new THREE.Shape()
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false)
  const hole = new THREE.Path()
  hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true)
  shape.holes.push(hole)
  return shape
}

function createBeaconFootShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(0.1, 0.08)
  shape.lineTo(-0.02, 0.08)
  shape.quadraticCurveTo(-0.1, 0.08, -0.1, 0)
  shape.lineTo(-0.1, -0.02)
  shape.quadraticCurveTo(-0.1, -0.1, -0.02, -0.1)
  shape.lineTo(0.02, -0.1)
  shape.lineTo(0.02, -0.16)
  shape.quadraticCurveTo(0.02, -0.22, 0.08, -0.22)
  shape.lineTo(0.14, -0.22)
  shape.quadraticCurveTo(0.2, -0.22, 0.2, -0.16)
  shape.lineTo(0.2, -0.04)
  shape.lineTo(0.1, -0.04)
  shape.closePath()
  return shape
}

function placeNodePart(
  shape: THREE.Shape,
  x: number,
  y: number,
  rotation: number,
): THREE.BufferGeometry {
  const geometry = extrudeCentered(shape)
  geometry.rotateZ(rotation)
  geometry.translate(x, y, 0)
  return geometry
}

function createBeaconGeometry(): THREE.BufferGeometry {
  const axis = Math.PI / 4.35
  const alongX = Math.cos(axis)
  const alongY = Math.sin(axis)
  const sideX = -alongY
  const sideY = alongX
  const place = (distance: number, side = 0) => ({
    x: alongX * distance + sideX * side,
    y: alongY * distance + sideY * side,
  })

  const foot = place(-0.72)
  const lower = place(-0.3)
  const ring = place(0.0, -0.38)
  const upper = place(0.24)
  const bar = place(0.7)

  const geometry = mergeNodeGeometries([
    placeNodePart(createBeaconFootShape(), foot.x, foot.y, axis),
    placeNodePart(createRoundedRectShape(0.34, 0.3, 0.07), lower.x, lower.y, axis),
    placeNodePart(createRingShape(0.19, 0.095), ring.x, ring.y, 0),
    placeNodePart(createRoundedRectShape(0.4, 0.32, 0.08), upper.x, upper.y, axis),
    placeNodePart(createRoundedRectShape(0.5, 0.18, 0.08), bar.x, bar.y, axis),
  ])
  geometry.computeBoundingBox()
  const center = new THREE.Vector3()
  geometry.boundingBox?.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function createHelmGeometry(): THREE.BufferGeometry {
  const spokes = 6
  const startAngle = Math.PI / 2
  const parts: THREE.BufferGeometry[] = [
    extrudeCentered(createRingShape(0.58, 0.46)),
    extrudeCentered(createRingShape(0.22, 0.09)),
  ]

  for (let index = 0; index < spokes; index += 1) {
    const angle = startAngle + (index / spokes) * Math.PI * 2
    const spoke = {
      x: Math.cos(angle) * 0.34,
      y: Math.sin(angle) * 0.34,
    }
    const handle = {
      x: Math.cos(angle) * 0.68,
      y: Math.sin(angle) * 0.68,
    }
    parts.push(placeNodePart(createRoundedRectShape(0.4, 0.08, 0.035), spoke.x, spoke.y, angle))
    parts.push(placeNodePart(createRoundedRectShape(0.22, 0.07, 0.035), handle.x, handle.y, angle))
  }

  const geometry = mergeNodeGeometries(parts)
  geometry.computeBoundingBox()
  const center = new THREE.Vector3()
  geometry.boundingBox?.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function createPenguinShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(-0.02, 0.72)
  shape.quadraticCurveTo(0.22, 0.7, 0.26, 0.5)
  shape.quadraticCurveTo(0.28, 0.4, 0.18, 0.34)
  shape.quadraticCurveTo(0.38, 0.33, 0.48, 0.28)
  shape.quadraticCurveTo(0.38, 0.22, 0.18, 0.24)
  shape.quadraticCurveTo(0.3, 0.08, 0.28, -0.16)
  shape.quadraticCurveTo(0.28, -0.34, 0.18, -0.42)
  shape.quadraticCurveTo(0.34, -0.46, 0.32, -0.58)
  shape.quadraticCurveTo(0.2, -0.68, 0.08, -0.56)
  shape.quadraticCurveTo(0.02, -0.48, -0.04, -0.5)
  shape.quadraticCurveTo(-0.1, -0.46, -0.16, -0.58)
  shape.quadraticCurveTo(-0.3, -0.68, -0.38, -0.56)
  shape.quadraticCurveTo(-0.38, -0.46, -0.24, -0.4)
  shape.quadraticCurveTo(-0.32, -0.18, -0.28, 0.12)
  shape.quadraticCurveTo(-0.3, 0.32, -0.24, 0.46)
  shape.quadraticCurveTo(-0.28, 0.66, -0.02, 0.72)

  const eye = new THREE.Path()
  eye.absarc(0.06, 0.5, 0.05, 0, Math.PI * 2, true)
  shape.holes.push(eye)
  return shape
}

function createPenguinFlipperShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(0.1, 0.08)
  shape.quadraticCurveTo(-0.02, 0.12, -0.16, 0.02)
  shape.quadraticCurveTo(-0.22, -0.1, -0.12, -0.18)
  shape.quadraticCurveTo(0.02, -0.16, 0.1, -0.04)
  shape.quadraticCurveTo(0.14, 0.02, 0.1, 0.08)
  return shape
}

function createPenguinGeometry(): THREE.BufferGeometry {
  const geometry = mergeNodeGeometries([
    extrudeCentered(createPenguinShape()),
    placeNodePart(createPenguinFlipperShape(), -0.34, -0.12, -0.35),
  ])
  geometry.computeBoundingBox()
  const center = new THREE.Vector3()
  geometry.boundingBox?.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function createFlameShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(-0.28, 0.02)
  shape.quadraticCurveTo(-0.4, 0.24, -0.3, 0.5)
  shape.quadraticCurveTo(-0.22, 0.7, -0.18, 0.56)
  shape.quadraticCurveTo(-0.14, 0.36, -0.06, 0.46)
  shape.quadraticCurveTo(-0.02, 0.86, 0.04, 0.78)
  shape.quadraticCurveTo(0.1, 0.52, 0.08, 0.38)
  shape.quadraticCurveTo(0.16, 0.56, 0.26, 0.64)
  shape.quadraticCurveTo(0.38, 0.42, 0.3, 0.18)
  shape.quadraticCurveTo(0.28, 0.06, 0.24, 0.02)
  shape.closePath()
  return shape
}

function createFlameBowlShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(-0.4, 0.02)
  shape.lineTo(-0.3, -0.12)
  shape.quadraticCurveTo(0, -0.2, 0.3, -0.12)
  shape.lineTo(0.4, 0.02)
  shape.quadraticCurveTo(0.22, -0.02, 0, -0.04)
  shape.quadraticCurveTo(-0.22, -0.02, -0.4, 0.02)
  return shape
}

function createFlameFootShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(-0.2, 0.02)
  shape.quadraticCurveTo(-0.2, -0.2, 0, -0.22)
  shape.quadraticCurveTo(0.2, -0.2, 0.2, 0.02)
  shape.closePath()
  return shape
}

function createFlameGeometry(): THREE.BufferGeometry {
  const geometry = mergeNodeGeometries([
    placeNodePart(createFlameShape(), 0, 0.16, 0),
    placeNodePart(createFlameBowlShape(), 0, -0.02, 0),
    placeNodePart(createRoundedRectShape(0.52, 0.1, 0.02), 0, -0.3, 0),
    placeNodePart(createFlameFootShape(), 0, -0.48, 0),
  ])
  geometry.computeBoundingBox()
  const center = new THREE.Vector3()
  geometry.boundingBox?.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function createDatabaseBand(y: number): THREE.BufferGeometry {
  const geometry = new THREE.TorusGeometry(0.47, 0.035, 16, 48)
  geometry.rotateX(Math.PI / 2)
  geometry.translate(0, y, 0)
  return geometry
}

function createDatabaseGeometry(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(0.46, 0.46, 0.92, 48)
  const top = new THREE.CylinderGeometry(0.5, 0.5, 0.08, 48)
  top.translate(0, 0.46, 0)
  const bottom = new THREE.CylinderGeometry(0.48, 0.48, 0.06, 48)
  bottom.translate(0, -0.46, 0)

  const geometry = mergeNodeGeometries([
    body,
    top,
    bottom,
    createDatabaseBand(0.18),
    createDatabaseBand(-0.16),
  ])
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function createCloudShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(-0.5, -0.16)
  shape.quadraticCurveTo(-0.62, -0.16, -0.62, -0.02)
  shape.quadraticCurveTo(-0.62, 0.16, -0.42, 0.2)
  shape.quadraticCurveTo(-0.4, 0.42, -0.16, 0.44)
  shape.quadraticCurveTo(0.02, 0.58, 0.22, 0.42)
  shape.quadraticCurveTo(0.46, 0.44, 0.52, 0.22)
  shape.quadraticCurveTo(0.66, 0.16, 0.62, -0.02)
  shape.quadraticCurveTo(0.6, -0.18, 0.42, -0.18)
  shape.lineTo(-0.5, -0.16)
  return shape
}

function createCloudGeometry(): THREE.BufferGeometry {
  const geometry = extrudeCentered(createCloudShape())
  geometry.computeBoundingBox()
  const center = new THREE.Vector3()
  geometry.boundingBox?.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function createAgentHeadShape(): THREE.Shape {
  const shape = createRoundedRectShape(0.68, 0.52, 0.14)
  const leftEye = new THREE.Path()
  leftEye.absarc(-0.14, 0.04, 0.07, 0, Math.PI * 2, true)
  const rightEye = new THREE.Path()
  rightEye.absarc(0.14, 0.04, 0.07, 0, Math.PI * 2, true)
  shape.holes.push(leftEye, rightEye)
  return shape
}

function createAgentBodyShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(-0.18, 0.16)
  shape.lineTo(0.18, 0.16)
  shape.quadraticCurveTo(0.4, 0.14, 0.42, -0.04)
  shape.lineTo(0.36, -0.28)
  shape.quadraticCurveTo(0.32, -0.36, 0.18, -0.36)
  shape.lineTo(-0.18, -0.36)
  shape.quadraticCurveTo(-0.32, -0.36, -0.36, -0.28)
  shape.lineTo(-0.42, -0.04)
  shape.quadraticCurveTo(-0.4, 0.14, -0.18, 0.16)
  return shape
}

function createAgentTipShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.absarc(0, 0, 0.09, 0, Math.PI * 2, false)
  return shape
}

function createAgentGeometry(): THREE.BufferGeometry {
  const geometry = mergeNodeGeometries([
    placeNodePart(createAgentHeadShape(), 0, 0.16, 0),
    placeNodePart(createAgentBodyShape(), 0, -0.28, 0),
    placeNodePart(createRoundedRectShape(0.08, 0.2, 0.03), 0, 0.52, 0),
    placeNodePart(createAgentTipShape(), 0, 0.68, 0),
  ])
  geometry.computeBoundingBox()
  const center = new THREE.Vector3()
  geometry.boundingBox?.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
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

function createStreamGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    placeNodePart(createRingShape(STREAM_HUB_OUTER, STREAM_HUB_INNER), STREAM_HUB.x, STREAM_HUB.y, 0),
  ]

  for (const satellite of STREAM_SATELLITES) {
    const dx = satellite.x - STREAM_HUB.x
    const dy = satellite.y - STREAM_HUB.y
    const distance = Math.hypot(dx, dy)
    const angle = Math.atan2(dy, dx)
    const start = STREAM_HUB_OUTER - STREAM_STEM * 0.45
    const end = distance - STREAM_SAT_OUTER + STREAM_STEM * 0.45
    const length = Math.max(0.08, end - start)
    const mid = (start + end) / 2
    parts.push(placeNodePart(createRingShape(STREAM_SAT_OUTER, STREAM_SAT_INNER), satellite.x, satellite.y, 0))
    parts.push(
      placeNodePart(
        createRoundedRectShape(length, STREAM_STEM, STREAM_STEM * 0.35),
        STREAM_HUB.x + Math.cos(angle) * mid,
        STREAM_HUB.y + Math.sin(angle) * mid,
        angle,
      ),
    )
  }

  const geometry = mergeNodeGeometries(parts)
  geometry.computeBoundingBox()
  const center = new THREE.Vector3()
  geometry.boundingBox?.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function createProxyBodyShape(): THREE.Shape {
  const shape = createRoundedRectShape(0.62, 0.7, 0.12)
  const hole = new THREE.Path()
  hole.moveTo(0, 0.2)
  hole.lineTo(0.16, 0)
  hole.lineTo(0, -0.2)
  hole.lineTo(-0.16, 0)
  hole.closePath()
  shape.holes.push(hole)
  return shape
}

function createProxyArrowShape(): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(-0.2, 0.12)
  shape.lineTo(0.04, 0.12)
  shape.lineTo(0.04, 0.26)
  shape.lineTo(0.26, 0)
  shape.lineTo(0.04, -0.26)
  shape.lineTo(0.04, -0.12)
  shape.lineTo(-0.2, -0.12)
  shape.closePath()
  return shape
}

function createProxyGeometry(): THREE.BufferGeometry {
  const geometry = mergeNodeGeometries([
    placeNodePart(createProxyArrowShape(), -0.58, 0, 0),
    placeNodePart(createProxyBodyShape(), 0, 0, 0),
    placeNodePart(createProxyArrowShape(), 0.58, 0, 0),
  ])
  geometry.computeBoundingBox()
  const center = new THREE.Vector3()
  geometry.boundingBox?.getCenter(center)
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function createArrowGeometry(size: number): THREE.BufferGeometry {
  const head = new THREE.ConeGeometry(size * 0.95, size * 1.8, 14)
  head.translate(0, size * 0.7, 0)
  const shaft = new THREE.CylinderGeometry(size * 0.28, size * 0.28, size * 1.45, 10)
  shaft.translate(0, -size * 0.72, 0)
  const geometry = mergeNodeGeometries([head, shaft])
  geometry.computeBoundingSphere()
  return geometry
}

export function createPacketGeometry(shape: PacketShape, size: number): THREE.BufferGeometry {
  switch (shape) {
    case 'box':
      return new THREE.BoxGeometry(size * 1.55, size * 1.55, size * 1.55)
    case 'octahedron':
      return new THREE.OctahedronGeometry(size)
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(size)
    case 'cone':
      return new THREE.ConeGeometry(size * 0.85, size * 2.1, 16)
    case 'cylinder':
      return new THREE.CylinderGeometry(size * 0.7, size * 0.7, size * 1.9, 16)
    case 'arrow':
      return createArrowGeometry(size)
    case 'sphere':
    default:
      return new THREE.SphereGeometry(size, 18, 18)
  }
}

export function createDottedLink(
  curve: THREE.Curve<THREE.Vector3>,
  width: number,
  material: THREE.Material,
): THREE.InstancedMesh {
  const length = Math.max(curve.getLength(), width * 2)
  const spacing = Math.max(width * 6, 0.12)
  const count = Math.max(4, Math.ceil(length / spacing) + 1)
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(width * 1.15, 10, 8), material, count)
  const dummy = new THREE.Object3D()

  for (let index = 0; index < count; index += 1) {
    dummy.position.copy(curve.getPoint(count === 1 ? 0 : index / (count - 1)))
    dummy.updateMatrix()
    mesh.setMatrixAt(index, dummy.matrix)
  }

  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()
  return mesh
}

export function applyNodeShader(material: THREE.MeshPhysicalMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 }
    material.userData.nodeShaderUniforms = shader.uniforms
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vNodeWorldPos;
varying vec3 vNodeWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vNodeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vNodeWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
varying vec3 vNodeWorldPos;
varying vec3 vNodeWorldNormal;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `float nodeFresnel = pow(1.0 - max(dot(normalize(vNodeWorldNormal), normalize(cameraPosition - vNodeWorldPos)), 0.0), 2.2);
float nodeScan = 0.5 + 0.5 * sin(vNodeWorldPos.y * 26.0 - uTime * 2.4);
float nodePulse = 0.5 + 0.5 * sin(uTime * 1.7);
gl_FragColor.rgb += nodeFresnel * 0.46;
gl_FragColor.rgb *= 0.86 + nodeScan * 0.14;
gl_FragColor.rgb += nodePulse * 0.055;
#include <dithering_fragment>`,
      )
  }
  material.customProgramCacheKey = () => 'node-rim-scan-pulse'
}

export function setNodeShaderTime(material: THREE.Material, time: number): void {
  const uniforms = material.userData.nodeShaderUniforms as { uTime?: { value: number } } | undefined
  if (uniforms?.uTime) uniforms.uTime.value = time
}

export function createNodeGeometry(shape: NodeShape): THREE.BufferGeometry {
  switch (shape) {
    case 'box':
      return new THREE.BoxGeometry(0.92, 0.92, 0.92)
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1.02, 48)
    case 'octahedron':
      return new THREE.OctahedronGeometry(0.72)
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(0.76)
    case 'sphere':
      return new THREE.SphereGeometry(0.68, 48, 32)
    case 'torus':
      return new THREE.TorusGeometry(0.56, 0.22, 28, 64)
    case 'cone':
      return new THREE.ConeGeometry(0.68, 1.18, 48)
    case 'layers':
      return createLayersGeometry()
    case 'sunburst':
      return createSunburstGeometry()
    case 'beacon':
      return createBeaconGeometry()
    case 'helm':
      return createHelmGeometry()
    case 'penguin':
      return createPenguinGeometry()
    case 'flame':
      return createFlameGeometry()
    case 'db':
      return createDatabaseGeometry()
    case 'cloud':
      return createCloudGeometry()
    case 'agent':
      return createAgentGeometry()
    case 'stream':
      return createStreamGeometry()
    case 'proxy':
      return createProxyGeometry()
  }
}

export function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  if (Array.isArray(material)) {
    material.forEach((entry) => entry.dispose())
    return
  }
  material.dispose()
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.Line ||
      child instanceof THREE.LineSegments ||
      child instanceof THREE.Points
    ) {
      child.geometry.dispose()
      disposeMaterial(child.material)
    }
  })
}

export function clearGroup(group: THREE.Group): void {
  const children = [...group.children]
  for (const child of children) {
    group.remove(child)
    disposeObject3D(child)
  }
}

export function hexColor(value: string): THREE.Color {
  return new THREE.Color(value)
}

export function floorSurfaceColor(background: string): THREE.Color {
  const color = hexColor(background)
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl)
  color.setHSL(hsl.h, Math.min(1, hsl.s * 0.9), Math.min(0.32, hsl.l + 0.055))
  return color
}

export function derivedFloorHex(background: string): string {
  const source = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(background) ? background : '#070c0e'
  return `#${floorSurfaceColor(source).getHexString()}`
}

const DEFAULT_FLOOR_FALLBACK = '#38484e'

export function contrastingLineColor(floor: string): string {
  const source = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(floor) ? floor : DEFAULT_FLOOR_FALLBACK
  const hex = source.length === 4
    ? `#${source[1]}${source[1]}${source[2]}${source[2]}${source[3]}${source[3]}`
    : source
  const red = Number.parseInt(hex.slice(1, 3), 16)
  const green = Number.parseInt(hex.slice(3, 5), 16)
  const blue = Number.parseInt(hex.slice(5, 7), 16)
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255
  return luminance > 0.52 ? '#102028' : '#F4EFE4'
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    const gradient = context.createRadialGradient(64, 64, 6, 64, 64, 62)
    gradient.addColorStop(0, 'rgba(0,0,0,0.62)')
    gradient.addColorStop(0.42, 'rgba(0,0,0,0.24)')
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

export function createSceneEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene()
  envScene.background = new THREE.Color('#121c20')

  const addGlow = (color: number, size: number, position: [number, number, number]) => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(size, 16, 12),
      new THREE.MeshBasicMaterial({ color }),
    )
    mesh.position.set(...position)
    envScene.add(mesh)
  }

  addGlow(0xfff3e4, 5.5, [9, 11, 7])
  addGlow(0x8eb8be, 4.2, [-8, 5, -5])
  addGlow(0xd5e6e2, 3.4, [0, 7, -10])

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(18, 32),
    new THREE.MeshBasicMaterial({ color: 0x0c1418 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -5
  envScene.add(ground)

  const pmrem = new THREE.PMREMGenerator(renderer)
  const texture = pmrem.fromScene(envScene, 0.08).texture
  pmrem.dispose()
  disposeObject3D(envScene)
  return texture
}
