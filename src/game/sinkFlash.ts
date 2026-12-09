import type { ShotQueueItem, SunkShip } from './shotQueue'
import type { Side } from './types'

/** How long one "LOST TO THE DESERT" flash stays up, fade in and out included. */
export const SINK_FLASH_MS = 1000
/** Under reduced motion the flash is a brief static fade instead. */
export const REDUCED_SINK_FLASH_MS = 800
/** A short gap between queued flashes, so each reads (and is announced) on its own. */
export const SINK_FLASH_GAP_MS = 120

export type SinkFlash = {
  readonly key: string
  readonly side: Side
  /** The big text over the board, e.g. "SANDCRAWLER LOST TO THE DESERT". */
  readonly text: string
  /** What the board's live region announces, naming whose ship it was. */
  readonly announcement: string
}

export const sinkFlashText = (name: string) => `${name.toUpperCase()} LOST TO THE DESERT`

export const sinkAnnouncement = (ship: SunkShip) =>
  `${ship.side === 'ai' ? 'Enemy' : 'Your'} ${ship.name} lost to the desert.`

/**
 * True while `item` is at the moment its sink explosion plays: a sinking shot's impact, a worm
 * strike that sank a ship as it submerges, or a special attack's impact that sank one. The flash
 * starts together with the explosion.
 */
export function isSinkMoment(item: ShotQueueItem | null): boolean {
  if (!item) return false
  switch (item.kind) {
    case 'shot':
      return item.phase === 'impact' && item.sunk.length > 0
    case 'worm-strike':
      return item.phase === 'submerge' && item.sunk.length > 0
    case 'power':
      return item.phase === 'impact' && item.sunk.length > 0
    default:
      return false
  }
}

/** One flash per ship `item` sinks on the `side` board, if it is at its sink moment; else none. */
export function sinkFlashesFor(item: ShotQueueItem | null, side: Side): readonly SinkFlash[] {
  if (!item || !isSinkMoment(item) || !('sunk' in item)) return []
  return item.sunk
    .filter((s) => s.side === side)
    .map((s) => ({
      key: `${item.id}:${s.id}`,
      side,
      text: sinkFlashText(s.name),
      announcement: sinkAnnouncement(s),
    }))
}

/**
 * The flashes for one board: the one on screen, the ones waiting behind it, and whether it is in
 * the short gap between two flashes. Several sinks in one turn play one after the other.
 */
export type SinkFlashQueue = {
  readonly shown: SinkFlash | null
  readonly pending: readonly SinkFlash[]
  readonly resting: boolean
}

export const createSinkFlashQueue = (): SinkFlashQueue => ({
  shown: null,
  pending: [],
  resting: false,
})

/** Adds flashes, skipping any already shown or waiting. The first shows at once if the board is free. */
export function enqueueSinkFlashes(
  q: SinkFlashQueue,
  flashes: readonly SinkFlash[],
): SinkFlashQueue {
  const known = new Set([...(q.shown ? [q.shown.key] : []), ...q.pending.map((f) => f.key)])
  const fresh = flashes.filter((f) => !known.has(f.key) && known.add(f.key))
  if (fresh.length === 0) return q
  const pending = [...q.pending, ...fresh]
  if (q.shown || q.resting) return { ...q, pending }
  const [first, ...rest] = pending
  return { shown: first!, pending: rest, resting: false }
}

/** The shown flash has ended: clear it, resting briefly first if another is waiting. */
export function finishSinkFlash(q: SinkFlashQueue): SinkFlashQueue {
  return { shown: null, pending: q.pending, resting: q.pending.length > 0 }
}

/** The gap after a flash has ended: show the next one waiting, if any. */
export function showNextSinkFlash(q: SinkFlashQueue): SinkFlashQueue {
  const [first, ...rest] = q.pending
  return { shown: first ?? null, pending: rest, resting: false }
}

export const sinkFlashMs = (reducedMotion: boolean) =>
  reducedMotion ? REDUCED_SINK_FLASH_MS : SINK_FLASH_MS
