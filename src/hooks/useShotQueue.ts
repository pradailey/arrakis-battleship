import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameEvent } from '../game'
import type { QueueSound, ShotQueueState } from '../game/shotQueue'
import {
  advanceQueue,
  createShotQueue,
  durationForItem,
  enqueueEvents,
  isQueueBusy,
} from '../game/shotQueue'

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(readReducedMotion)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return reduced
}

/**
 * Presentation-layer event queue hook.
 * Drives missile flight -> impact -> worm / game-over animations strictly one at a time,
 * invoking `onSound` at launch, impact landing, worm events, and match end.
 */
export function useShotQueue(onSound: (sound: QueueSound) => void) {
  const [queue, setQueue] = useState<ShotQueueState>(createShotQueue)
  const queueRef = useRef(queue)
  const onSoundRef = useRef(onSound)
  const reducedMotion = useReducedMotion()
  const reducedMotionRef = useRef(reducedMotion)

  useEffect(() => {
    onSoundRef.current = onSound
  }, [onSound])

  useEffect(() => {
    reducedMotionRef.current = reducedMotion
  }, [reducedMotion])

  const enqueue = useCallback((events: readonly GameEvent[]) => {
    const step = enqueueEvents(queueRef.current, events)
    queueRef.current = step.state
    setQueue(step.state)
    if (step.sound) onSoundRef.current(step.sound)
  }, [])

  const isBusy = useCallback(() => isQueueBusy(queueRef.current), [])

  const active = queue.active
  const activeKey =
    active === null
      ? null
      : active.kind === 'shot'
        ? `${active.id}:${active.phase}`
        : `${active.id}`

  // Keyed strictly on the active item's id and phase so unrelated re-renders never reset the timer.
  useEffect(() => {
    if (activeKey === null) return
    const current = queueRef.current.active
    if (!current) return
    const ms = durationForItem(current, reducedMotionRef.current)
    const id = setTimeout(() => {
      const step = advanceQueue(queueRef.current)
      queueRef.current = step.state
      setQueue(step.state)
      if (step.sound) onSoundRef.current(step.sound)
    }, ms)
    return () => clearTimeout(id)
  }, [activeKey])

  return {
    queue,
    busy: isQueueBusy(queue),
    reducedMotion,
    enqueue,
    isBusy,
  }
}
