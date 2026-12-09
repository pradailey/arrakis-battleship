import type { CSSProperties } from 'react'
import { specialReadyCopy } from '../content/battleCopy'
import type { ShotQueueItem } from '../game/shotQueue'
import { durationForItem } from '../game/shotQueue'
import './SpecialReadyBanner.css'

type Props = {
  active: ShotQueueItem | null
  reducedMotion: boolean
}

/**
 * On-screen notice when the local player earns a special weapon charge (or hits the cap).
 * Driven strictly by the F6 event queue so it never overlaps the worm banner, a sink flash,
 * or a special attack cinematic. Non-blocking, never captures clicks, and announces via an
 * ARIA live region.
 */
export function SpecialReadyBanner({ active, reducedMotion }: Props) {
  const item = active?.kind === 'special-ready' ? active : null
  const copy = item ? specialReadyCopy(item.power, item.charges, item.full) : null
  const ms = item ? durationForItem(item, reducedMotion) : 0

  return (
    <div
      className={`special-ready-layer${reducedMotion ? ' special-ready-layer--reduced' : ''}`}
      data-testid="special-ready-layer"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      {item && copy && (
        <div
          key={item.id}
          className={`special-ready-banner${item.full ? ' special-ready-banner--full' : ''}`}
          data-testid="special-ready-banner"
          data-variant={item.full ? 'full' : 'ready'}
          data-power={item.power}
          data-charges={item.charges}
          aria-hidden="true"
          style={{ '--special-ready-ms': `${ms}ms` } as CSSProperties}
        >
          <strong className="special-ready-banner__title">{copy.heading}</strong>
          <span className="special-ready-banner__detail">{copy.detail}</span>
        </div>
      )}
      <p
        className="special-ready-layer__live"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="special-ready-live"
      >
        {copy?.announcement ?? ''}
      </p>
    </div>
  )
}
