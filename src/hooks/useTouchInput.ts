import { useEffect, useState } from 'react'

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false
  if (typeof window.matchMedia === 'function') {
    const coarse = window.matchMedia('(pointer: coarse)')
    if (coarse.matches) return true
  }
  return 'ontouchstart' in window && navigator.maxTouchPoints > 0
}

/** True on touch-first devices. `override` skips detection (primarily for tests). */
export function useTouchInput(override?: boolean): boolean {
  const [detected, setDetected] = useState(detectTouchDevice)

  useEffect(() => {
    if (override !== undefined || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(pointer: coarse)')
    const sync = () => setDetected(detectTouchDevice())
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [override])

  return override ?? detected
}
