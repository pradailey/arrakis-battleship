import { useEffect, useState } from 'react'
import type { Side } from '../game'
import type { ShotQueueItem } from '../game/shotQueue'
import {
  createSinkFlashQueue,
  enqueueSinkFlashes,
  finishSinkFlash,
  isSinkMoment,
  showNextSinkFlash,
  SINK_FLASH_GAP_MS,
  sinkFlashesFor,
  sinkFlashMs,
} from '../game/sinkFlash'
import type { SinkFlashQueue } from '../game/sinkFlash'
import './SinkFlash.css'

type Props = {
  /** The animation playing now: its sink moment starts a flash for each ship it sinks here. */
  active: ShotQueueItem | null
  /** Which board this overlay sits on. */
  side: Side
  reducedMotion: boolean
  /** Starting queue, for tests. */
  initial?: SinkFlashQueue
}

/**
 * "<SHIP> LOST TO THE DESERT" over a board, for about a second, as its sink explosion plays.
 * It never takes clicks, and a live region announces each sinking.
 */
export function SinkFlash({ active, side, reducedMotion, initial }: Props) {
  const [queue, setQueue] = useState(initial ?? createSinkFlashQueue)
  const [seen, setSeen] = useState<ShotQueueItem | null>(null)
  if (active !== seen) {
    setSeen(active)
    if (isSinkMoment(active)) setQueue((q) => enqueueSinkFlashes(q, sinkFlashesFor(active, side)))
  }

  const { shown, resting } = queue
  const ms = sinkFlashMs(reducedMotion)
  useEffect(() => {
    if (!shown && !resting) return
    const t = setTimeout(
      () => setQueue(shown ? finishSinkFlash : showNextSinkFlash),
      shown ? ms : SINK_FLASH_GAP_MS,
    )
    return () => clearTimeout(t)
  }, [shown, resting, ms])

  return (
    <div className={`sink-flash${reducedMotion ? ' sink-flash--reduced' : ''}`} data-side={side}>
      {shown && (
        <p
          key={shown.key}
          className="sink-flash__text"
          aria-hidden="true"
          style={{ animationDuration: `${ms}ms` }}
        >
          {shown.text}
        </p>
      )}
      <p className="sink-flash__live" role="status" aria-live="polite" aria-atomic="true">
        {shown?.announcement ?? ''}
      </p>
    </div>
  )
}
