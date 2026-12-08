import type { GameEvent, Phase, Winner } from './game'
import type { Coord, ShotResult, Side } from './types'

/** Visual impact category for a landed projectile. */
export type ImpactKind = 'ship' | 'sand' | 'rock'

/**
 * A shot flies, then lands. A shot that sinks a ship has a third phase: once the explosion has
 * finished, the wreck settles into the sand while the sinking sound plays.
 */
export type ShotAnimPhase = 'flight' | 'impact' | 'sinking'

export type QueueSound =
  'launch' | 'hit' | 'miss' | 'rock' | 'sink' | 'wormWarning' | 'wormAttack' | 'win' | 'lose'

export type ShotQueueItem =
  | {
      readonly kind: 'shot'
      readonly id: number
      readonly by: Side
      readonly target: Side
      readonly coord: Coord
      readonly result: ShotResult
      readonly impact: ImpactKind
      readonly phase: ShotAnimPhase
    }
  | {
      readonly kind: 'worm-warning'
      readonly id: number
      readonly line: readonly Coord[]
    }
  | {
      readonly kind: 'worm-strike'
      readonly id: number
      readonly line: readonly Coord[]
    }
  | {
      readonly kind: 'game-over'
      readonly id: number
      readonly winner: Winner
    }

export type ShotQueueState = {
  readonly active: ShotQueueItem | null
  readonly pending: readonly ShotQueueItem[]
  readonly nextId: number
}

export type QueueStep = {
  readonly state: ShotQueueState
  readonly sound: QueueSound | null
}

/** Flight duration in milliseconds (within the 400–700 ms spec). */
export const FLIGHT_MS = 420
export const IMPACT_MS = 220
export const WORM_WARNING_MS = 350
export const WORM_STRIKE_MS = 480
export const GAME_OVER_MS = 280
/**
 * How long a sinking shot's impact lasts: the length of the hit explosion
 * (`HEAVY_EXPLOSION_SECONDS` in src/audio/synth.ts). The sinking sound starts when it ends, so the
 * two never overlap. Reduced motion keeps this gap, because it times sound, not motion.
 */
export const SINK_DELAY_MS = 900
/** The sinking phase covers the wreck's 600 ms settle-into-sand transition (SunkReveal.css). */
export const SINKING_MS = 650

/** Reduced-motion durations: short flash instead of full projectile flight. */
export const REDUCED_FLIGHT_MS = 90
export const REDUCED_IMPACT_MS = 140
export const REDUCED_WORM_MS = 220
export const REDUCED_GAME_OVER_MS = 140
export const REDUCED_SINKING_MS = 250

export const SHOT_RESULT_SOUND: Readonly<Record<ShotResult, QueueSound>> = {
  miss: 'miss',
  rock: 'rock',
  hit: 'hit',
  sunk: 'hit',
}

/** Played when a sinking shot's explosion ends, together with the sunk reveal. */
export const SINKING_SOUND: QueueSound = 'sink'

export const SHOT_RESULT_IMPACT: Readonly<Record<ShotResult, ImpactKind>> = {
  miss: 'sand',
  rock: 'rock',
  hit: 'ship',
  sunk: 'ship',
}

/** Maps a resolved shot outcome to the impact sound played on landing. A sinking shot explodes. */
export function shotSoundFor(result: ShotResult): QueueSound {
  return SHOT_RESULT_SOUND[result]
}

/** Maps a resolved shot outcome to one of the three visual impact types. */
export function impactForResult(result: ShotResult): ImpactKind {
  return SHOT_RESULT_IMPACT[result]
}

export function createShotQueue(): ShotQueueState {
  return { active: null, pending: [], nextId: 1 }
}

export function isQueueBusy(queue: ShotQueueState): boolean {
  return queue.active !== null || queue.pending.length > 0
}

/** Player input is locked unless it is the player's turn and no animation is active or queued. */
export function isInputLocked(queue: ShotQueueState, phase: Phase): boolean {
  return phase !== 'player-turn' || isQueueBusy(queue)
}

/** True while a shot aimed at `(target, coord)` has not yet landed. */
export function isCoordInFlight(queue: ShotQueueState, target: Side, coord: Coord): boolean {
  const { active, pending } = queue
  if (
    active?.kind === 'shot' &&
    active.phase === 'flight' &&
    active.target === target &&
    active.coord.r === coord.r &&
    active.coord.c === coord.c
  ) {
    return true
  }
  return pending.some(
    (item) =>
      item.kind === 'shot' &&
      item.target === target &&
      item.coord.r === coord.r &&
      item.coord.c === coord.c,
  )
}

export function durationForItem(item: ShotQueueItem, reducedMotion: boolean): number {
  switch (item.kind) {
    case 'shot':
      if (item.phase === 'flight') return reducedMotion ? REDUCED_FLIGHT_MS : FLIGHT_MS
      if (item.phase === 'sinking') return reducedMotion ? REDUCED_SINKING_MS : SINKING_MS
      if (item.result === 'sunk') return SINK_DELAY_MS
      return reducedMotion ? REDUCED_IMPACT_MS : IMPACT_MS
    case 'worm-warning':
      return reducedMotion ? REDUCED_WORM_MS : WORM_WARNING_MS
    case 'worm-strike':
      return reducedMotion ? REDUCED_WORM_MS : WORM_STRIKE_MS
    case 'game-over':
      return reducedMotion ? REDUCED_GAME_OVER_MS : GAME_OVER_MS
  }
}

function startSoundFor(item: ShotQueueItem): QueueSound {
  switch (item.kind) {
    case 'shot':
      return 'launch'
    case 'worm-warning':
      return 'wormWarning'
    case 'worm-strike':
      return 'wormAttack'
    case 'game-over':
      return item.winner === 'player' ? 'win' : 'lose'
  }
}

function toQueueItem(event: GameEvent, id: number): ShotQueueItem {
  switch (event.type) {
    case 'shot':
      return {
        kind: 'shot',
        id,
        by: event.by,
        target: event.by === 'player' ? 'ai' : 'player',
        coord: event.coord,
        result: event.result,
        impact: impactForResult(event.result),
        phase: 'flight',
      }
    case 'worm-warning':
      return { kind: 'worm-warning', id, line: event.line }
    case 'worm-strike':
      return { kind: 'worm-strike', id, line: event.line }
    case 'game-over':
      return { kind: 'game-over', id, winner: event.winner }
  }
}

/**
 * Enqueues resolved game events in FIFO order.
 * If the queue is idle, activates the first item immediately and returns its start sound.
 * If an item is already active, appends everything to `pending` so shots never overlap.
 */
export function enqueueEvents(queue: ShotQueueState, events: readonly GameEvent[]): QueueStep {
  if (events.length === 0) return { state: queue, sound: null }
  let nextId = queue.nextId
  const incoming = events.map((ev) => toQueueItem(ev, nextId++))
  if (queue.active === null) {
    const [first, ...rest] = incoming
    return {
      state: { active: first ?? null, pending: rest, nextId },
      sound: first ? startSoundFor(first) : null,
    }
  }
  return {
    state: {
      active: queue.active,
      pending: [...queue.pending, ...incoming],
      nextId,
    },
    sound: null,
  }
}

/**
 * Advances the active item when its current phase finishes.
 * A shot in `'flight'` transitions to `'impact'` and emits its landing sound. A sinking shot then
 * moves from `'impact'` to `'sinking'` and emits the sinking sound. Any other active item completes
 * and promotes the next pending item.
 */
export function advanceQueue(queue: ShotQueueState): QueueStep {
  const { active, pending, nextId } = queue
  if (!active) return { state: queue, sound: null }
  if (active.kind === 'shot' && active.phase === 'flight') {
    const landed: ShotQueueItem = { ...active, phase: 'impact' }
    return {
      state: { active: landed, pending, nextId },
      sound: shotSoundFor(active.result),
    }
  }
  if (active.kind === 'shot' && active.phase === 'impact' && active.result === 'sunk') {
    return {
      state: { active: { ...active, phase: 'sinking' }, pending, nextId },
      sound: SINKING_SOUND,
    }
  }
  const [next, ...rest] = pending
  if (!next) {
    return {
      state: { active: null, pending: [], nextId },
      sound: null,
    }
  }
  return {
    state: { active: next, pending: rest, nextId },
    sound: startSoundFor(next),
  }
}
