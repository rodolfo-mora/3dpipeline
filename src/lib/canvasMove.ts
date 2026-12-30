const MOVE_KEYS = new Set(['w', 'a', 's', 'd'])

export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable)
  )
}

export function canvasMoveKey(event: KeyboardEvent): 'w' | 'a' | 's' | 'd' | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null
  const key = event.key.toLowerCase()
  if (key === 'w' || key === 'a' || key === 's' || key === 'd') return key
  return null
}

export function canvasMoveVector(held: ReadonlySet<string>): { strafe: number; advance: number } {
  const strafe = (held.has('d') ? 1 : 0) - (held.has('a') ? 1 : 0)
  const advance = (held.has('w') ? 1 : 0) - (held.has('s') ? 1 : 0)
  const length = Math.hypot(strafe, advance)
  if (length === 0) return { strafe: 0, advance: 0 }
  return { strafe: strafe / length, advance: advance / length }
}

export function floorMoveFrom2D(held: ReadonlySet<string>, distance: number): { x: number; z: number } {
  const { strafe, advance } = canvasMoveVector(held)
  return { x: strafe * distance || 0, z: -advance * distance || 0 }
}

export function floorMoveFromOrbit(
  theta: number,
  held: ReadonlySet<string>,
  distance: number,
): { x: number; z: number } {
  const { strafe, advance } = canvasMoveVector(held)
  const forwardX = -Math.sin(theta)
  const forwardZ = -Math.cos(theta)
  const rightX = Math.cos(theta)
  const rightZ = -Math.sin(theta)
  return {
    x: (rightX * strafe + forwardX * advance) * distance,
    z: (rightZ * strafe + forwardZ * advance) * distance,
  }
}

export function bindCanvasMoveKeys(): {
  held: Set<string>
  boosted: () => boolean
  dispose: () => void
} {
  const held = new Set<string>()
  let boost = false

  const onKeyDown = (event: KeyboardEvent) => {
    boost = event.shiftKey
    if (isTypingTarget(event.target) || isTypingTarget(document.activeElement)) return
    const key = canvasMoveKey(event)
    if (!key) return
    event.preventDefault()
    held.add(key)
  }

  const onKeyUp = (event: KeyboardEvent) => {
    boost = event.shiftKey
    const key = event.key.toLowerCase()
    if (MOVE_KEYS.has(key)) held.delete(key)
  }

  const onBlur = () => {
    held.clear()
    boost = false
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)

  return {
    held,
    boosted: () => boost,
    dispose: () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    },
  }
}
