import { useEffect, useState } from 'react'
import { HIGH_EPS, NORMAL_EPS } from '../lib/constants'
import type { TrafficMode } from '../types/pipeline'

export function useEpsCounter(trafficMode: TrafficMode, alertActive: boolean): number {
  const [eps, setEps] = useState(NORMAL_EPS)

  useEffect(() => {
    const base = trafficMode === 'high' ? HIGH_EPS : NORMAL_EPS
    const tick = () => {
      const jitter = Math.round((Math.random() - 0.5) * (trafficMode === 'high' ? 900 : 280))
      const alertBoost = alertActive ? 640 : 0
      setEps(Math.max(0, base + jitter + alertBoost))
    }
    tick()
    const id = window.setInterval(tick, 700)
    return () => window.clearInterval(id)
  }, [trafficMode, alertActive])

  return eps
}
