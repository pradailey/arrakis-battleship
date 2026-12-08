import type { GameEvent, Phase, Winner } from './game'
import type { Coord, ShotResult, Side } from './types'
import { sameCoord } from './board'

/** Visual impact category for a landed projectile. */
export type ImpactKind = 'ship' | 'sand' | 'rock'

/**
 * A shot flies, then lands. A shot that sinks a ship has a third phase: once the explosion has
 * finished, the wreck settles into the sand while the sinking sound plays.
 */
export type ShotAnimPhase = 'flight' | 'impact' | 'sinking'

/**
 * A worm strike plays in three phases: sand ripples run toward the line while the rumble builds
 * ('approach'), the screen shakes as the worm surfaces and sweeps the 3 cells with a roar
 * ('surface'), and it sinks back while the damage shows ('submerge').
 */
export type WormAnimPhase = 'approach' | 'surface' | 'submerge'

export type QueueSound =
  | 'launch'
  | 'hit'
  | 'miss'
  | 'rock'
  | 'sink'
  | 'wormWarning'
  | 'wormApproach'
  | 'wormAttack'
  | 'win'
  | 'lose'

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
      /** The board the worm sign is on. */
      readonly target: Side
      readonly line: readonly Coord[]
    }
  | {
      readonly kind: 'worm-strike'
      readonly id: number
      readonly target: Side
      readonly line: readonly Coord[]
      /** Ship cells the worm damages. They stay hidden until the worm has swept past them. */
      readonly hits: readonly Coord[]
      /** True if the strike sinks a ship: the sinking sound plays as the worm submerges. */
      readonly sinks: boolean
      readonly phase: WormAnimPhase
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
/** Worm sign: the banner and tremor. */
export const WORM_WARNING_MS = 1000
export const WORM_APPROACH_MS = 900
export const WORM_SURFACE_MS = 1100
export const WORM_SUBMERGE_MS = 500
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
/** Reduced motion: a flash and one ripple ring per phase, with no shake or sweep. */
export const REDUCED_WORM_PHASE_MS = 250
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
      if (item.phase === 'submerge' && item.sinks) {
        return reducedMotion ? REDUCED_SINKING_MS : SINKING_MS
      }
      if (reducedMotion) return REDUCED_WORM_PHASE_MS
      if (item.phase === 'approach') return WORM_APPROACH_MS
      return item.phase === 'surface' ? WORM_SURFACE_MS : WORM_SUBMERGE_MS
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
      return 'wormApproach'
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
      return { kind: 'worm-warning', id, target: event.target, line: event.line }
    case 'worm-strike':
      return {
        kind: 'worm-strike',
        id,
        target: event.target,
        line: event.line,
        hits: event.hits.map((h) => h.coord),
        sinks: event.sunk.length > 0,
        phase: 'approach',
      }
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
 * moves from `'impact'` to `'sinking'` and emits the sinking sound. A worm strike moves from
 * `'approach'` to `'surface'` (attack roar) to `'submerge'` (sinking sound if it sank a ship). Any
 * other active item completes and promotes the next pending item.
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
  if (active.kind === 'worm-strike' && active.phase !== 'submerge') {
    const surfacing = active.phase === 'approach'
    return {
      state: { active: { ...active, phase: surfacing ? 'surface' : 'submerge' }, pending, nextId },
      sound: surfacing ? 'wormAttack' : active.sinks ? SINKING_SOUND : null,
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

const queuedItems = (queue: ShotQueueState): readonly ShotQueueItem[] =>
  queue.active ? [queue.active, ...queue.pending] : queue.pending

/** A worm strike that has not yet swept its line: still approaching or surfacing, or queued. */
const isStrikeUnswept = (item: ShotQueueItem, target: Side): boolean =>
  item.kind === 'worm-strike' && item.target === target && item.phase !== 'submerge'

/** True while a queued worm strike on `target` will damage `coord` but has not swept past it yet. */
export function isWormHitPending(queue: ShotQueueState, target: Side, coord: Coord): boolean {
  return queuedItems(queue).some(
    (item) =>
      isStrikeUnswept(item, target) &&
      item.kind === 'worm-strike' &&
      item.hits.some((hit) => sameCoord(hit, coord)),
  )
}

/**
 * The worm-sign line to draw on `target`'s board, given the game's current sign. A sign appears
 * when its warning starts playing, and stays until the worm has swept the line.
 */
export function shownWormSign(
  queue: ShotQueueState,
  sign: readonly Coord[] | null,
  target: Side,
): readonly Coord[] | null {
  const items = queuedItems(queue)
  const strike = items.find((item) => isStrikeUnswept(item, target))
  if (strike?.kind === 'worm-strike') return strike.line
  const warningQueued = queue.pending.some(
    (item) => item.kind === 'worm-warning' && item.target === target,
  )
  return warningQueued ? null : sign
}
