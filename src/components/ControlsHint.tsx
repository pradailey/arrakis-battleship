import { useEffect, useState } from 'react'

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false
  if (typeof window.matchMedia === 'function') {
    const coarse = window.matchMedia('(pointer: coarse)')
    if (coarse.matches) return true
  }
  return 'ontouchstart' in window && navigator.maxTouchPoints > 0
}

type Props = {
  /** Override touch detection (primarily for tests). */
  isTouch?: boolean
}

export function ControlsHint({ isTouch: touchOverride }: Props) {
  const [detectedTouch, setDetectedTouch] = useState(detectTouchDevice)

  useEffect(() => {
    if (touchOverride !== undefined || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(pointer: coarse)')
    const sync = () => setDetectedTouch(detectTouchDevice())
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [touchOverride])

  const isTouch = touchOverride ?? detectedTouch

  return (
    <section
      className="controls-hint panel"
      aria-label="Placement controls"
      data-input-mode={isTouch ? 'touch' : 'pointer'}
    >
      <h3 className="controls-hint__title">Controls</h3>
      {isTouch ? (
        <p className="controls-hint__touch">
          Tap to select, drag to move, and tap again to rotate.
        </p>
      ) : (
        <ul className="controls-hint__list">
          <li>Drag a ship onto the grid to place it.</li>
          <li>Drag a placed ship to move it.</li>
          <li>
            Click a ship, or press <kbd className="keycap">R</kbd>, to rotate it.
          </li>
          <li>
            <span className="keycap-group" aria-label="Arrow keys">
              <kbd className="keycap" aria-hidden="true">
                ↑
              </kbd>
              <kbd className="keycap" aria-hidden="true">
                ↓
              </kbd>
              <kbd className="keycap" aria-hidden="true">
                ←
              </kbd>
              <kbd className="keycap" aria-hidden="true">
                →
              </kbd>
            </span>{' '}
            move the selected ship, and <kbd className="keycap">Enter</kbd> places it.
          </li>
        </ul>
      )}
    </section>
  )
}
