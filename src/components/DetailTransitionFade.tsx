import { useEffect, useState } from 'react'
import { detailTransitionFade, detailTransitionProgress } from '../lib/detailTransition'
import { usePipelineStore } from '../store/usePipelineStore'

export function DetailTransitionFade() {
  const detailTransition = usePipelineStore((state) => state.detailTransition)
  const backgroundColor = usePipelineStore((state) => state.backgroundColor)
  const [opacity, setOpacity] = useState(0)

  useEffect(() => {
    if (!detailTransition) return
    let frame = 0
    const tick = () => {
      const live = usePipelineStore.getState().detailTransition
      if (!live) {
        setOpacity(0)
        return
      }
      usePipelineStore.getState().advanceDetailTransition()
      const current = usePipelineStore.getState().detailTransition
      setOpacity(current ? detailTransitionFade(detailTransitionProgress(current.startedAt)) : 0)
      if (current) frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [detailTransition])

  const shown = detailTransition ? opacity : 0
  if (shown <= 0.01) return null
  return (
    <div
      className="pointer-events-none absolute inset-0 z-20"
      style={{
        background: /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(backgroundColor) ? backgroundColor : '#070c0e',
        opacity: shown,
      }}
    />
  )
}
