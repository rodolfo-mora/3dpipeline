import { clampRegion, regionAt, regionCenter } from './constants'

export const ANIMATION_HOLD_S = 1.6
export const ANIMATION_TRAVEL_S = 2.4
export const MAX_ANIMATION_STOPS = 16
export const ANIMATION_ARRIVAL_EPS = 1.2
export const MIN_ANIMATION_DURATION = 2
export const MAX_ANIMATION_DURATION = 60
export const DEFAULT_ANIMATION_DURATION = 8
export const REGION_FLY_DURATION = 2.4

export interface AnimationPoint {
  x: number
  z: number
  region: number
}

export interface AnimationSample {
  x: number
  z: number
  travel: number
  region: number
  done: boolean
}

export function clampAnimationDuration(value: unknown): number {
  const duration = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(duration)) return DEFAULT_ANIMATION_DURATION
  return Math.min(MAX_ANIMATION_DURATION, Math.max(MIN_ANIMATION_DURATION, Math.round(duration)))
}

export function clampAnimationStops(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  const stops: number[] = []
  for (const entry of value) {
    if (typeof entry !== 'number' || !Number.isInteger(entry)) continue
    const region = clampRegion(entry)
    if (stops[stops.length - 1] === region) continue
    stops.push(region)
    if (stops.length >= MAX_ANIMATION_STOPS) break
  }
  return stops
}

export function isNearRegion(x: number, z: number, region: number): boolean {
  const center = regionCenter(region)
  return Math.hypot(x - center.x, z - center.z) <= ANIMATION_ARRIVAL_EPS
}

export function animationPath(stops: number[], origin: { x: number; z: number }): AnimationPoint[] {
  const cleaned = clampAnimationStops(stops)
  const points: AnimationPoint[] = []
  const originRegion = regionAt(origin.x, origin.z)
  if (cleaned.length === 0) {
    return [{ x: origin.x, z: origin.z, region: originRegion }]
  }
  if (!isNearRegion(origin.x, origin.z, cleaned[0])) {
    points.push({ x: origin.x, z: origin.z, region: originRegion })
  }
  for (const region of cleaned) {
    const center = regionCenter(region)
    points.push({ x: center.x, z: center.z, region })
  }
  return points
}

function easeInOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return clamped < 0.5 ? 2 * clamped * clamped : 1 - (-2 * clamped + 2) ** 2 / 2
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function holdSample(point: AnimationPoint): AnimationSample {
  return { x: point.x, z: point.z, travel: 0, region: point.region, done: false }
}

function naturalDurationSeconds(points: AnimationPoint[], loop: boolean): number {
  const hops = Math.max(0, points.length - 1) + (loop && points.length > 1 ? 1 : 0)
  return points.length * ANIMATION_HOLD_S + hops * ANIMATION_TRAVEL_S
}

function animationTiming(
  points: AnimationPoint[],
  loop: boolean,
  durationSeconds?: number,
): { hold: number; travel: number; cycle: number } {
  const natural = naturalDurationSeconds(points, loop)
  const cycle = durationSeconds === undefined ? natural : clampAnimationDuration(durationSeconds)
  const scale = natural > 0 ? cycle / natural : 1
  return {
    hold: ANIMATION_HOLD_S * scale,
    travel: ANIMATION_TRAVEL_S * scale,
    cycle,
  }
}

export function animationDurationSeconds(
  stops: number[],
  origin: { x: number; z: number },
  loop = false,
  durationSeconds?: number,
): number {
  const points = animationPath(stops, origin)
  if (points.length < 2 && clampAnimationStops(stops).length < 2) return 0
  return animationTiming(points, loop, durationSeconds).cycle
}

export function sampleRegionAnimation(
  stops: number[],
  origin: { x: number; z: number },
  elapsedSeconds: number,
  loop = false,
  durationSeconds?: number,
): AnimationSample {
  const points = animationPath(stops, origin)
  if (points.length === 0) {
    return { x: origin.x, z: origin.z, travel: 0, region: regionAt(origin.x, origin.z), done: true }
  }
  const timing = animationTiming(points, loop, durationSeconds)
  if (points.length === 1) {
    return { ...holdSample(points[0]), done: elapsedSeconds >= timing.hold }
  }

  if (!loop && elapsedSeconds >= timing.cycle) {
    const last = points[points.length - 1]
    return { ...holdSample(last), done: true }
  }

  let time = loop ? elapsedSeconds % timing.cycle : Math.max(0, elapsedSeconds)
  for (let index = 0; index < points.length; index += 1) {
    if (time < timing.hold) return holdSample(points[index])
    time -= timing.hold
    const next = points[index + 1] ?? (loop ? points[0] : null)
    if (!next) break
    if (time < timing.travel) {
      const t = easeInOut(time / timing.travel)
      return {
        x: lerp(points[index].x, next.x, t),
        z: lerp(points[index].z, next.z, t),
        travel: Math.sin(t * Math.PI),
        region: t < 0.5 ? points[index].region : next.region,
        done: false,
      }
    }
    time -= timing.travel
  }

  const last = points[points.length - 1]
  return { ...holdSample(last), done: !loop }
}

export function sampleRegionFly(
  origin: { x: number; z: number },
  targetRegion: number,
  elapsedSeconds: number,
  durationSeconds = REGION_FLY_DURATION,
): AnimationSample {
  const region = clampRegion(targetRegion)
  const destination = regionCenter(region)
  const duration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : REGION_FLY_DURATION
  if (elapsedSeconds >= duration) {
    return { x: destination.x, z: destination.z, travel: 0, region, done: true }
  }
  const t = easeInOut(Math.max(0, elapsedSeconds) / duration)
  return {
    x: lerp(origin.x, destination.x, t),
    z: lerp(origin.z, destination.z, t),
    travel: Math.sin(t * Math.PI),
    region: t < 0.5 ? regionAt(origin.x, origin.z) : region,
    done: false,
  }
}

export function sampleActiveAnimation(
  playbackStops: number[] | null,
  stops: number[],
  origin: { x: number; z: number },
  elapsedSeconds: number,
  loop = false,
  durationSeconds?: number,
): AnimationSample {
  if (playbackStops && playbackStops.length > 0) {
    return sampleRegionFly(origin, playbackStops[playbackStops.length - 1], elapsedSeconds, durationSeconds)
  }
  return sampleRegionAnimation(stops, origin, elapsedSeconds, loop, durationSeconds)
}
