export const DETAIL_TRANSITION_MS = 1400
export const DETAIL_SWAP_AT = 0.52

export interface DetailTransition {
  kind: 'enter' | 'leave'
  nodeId: string
  nodeX: number
  nodeZ: number
  startedAt: number
  swapped: boolean
  savedCameraView: {
    theta: number
    phi: number
    radius: number
    targetX: number
    targetZ: number
  } | null
}

export function shouldSkipDetailTransition(): boolean {
  if (typeof requestAnimationFrame !== 'function') return true
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return true
  return false
}

export function detailTransitionProgress(startedAt: number, now = performance.now()): number {
  return Math.min(1, Math.max(0, (now - startedAt) / DETAIL_TRANSITION_MS))
}

export function easeInOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return clamped < 0.5 ? 2 * clamped * clamped : 1 - (-2 * clamped + 2) ** 2 / 2
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function detailTransitionFade(progress: number): number {
  if (progress < 0.4 || progress > 0.64) return 0
  if (progress < DETAIL_SWAP_AT) return easeInOut((progress - 0.4) / (DETAIL_SWAP_AT - 0.4))
  return 1 - easeInOut((progress - DETAIL_SWAP_AT) / (0.64 - DETAIL_SWAP_AT))
}
