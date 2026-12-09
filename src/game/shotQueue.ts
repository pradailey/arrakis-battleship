import type { GameEvent, GameState, Phase, Winner } from './game'
import { powerOf } from './game'
import type { NormalWeaponId, PowerId } from './powers'
import { chargeEarned, POWER_MAX_CHARGES, POWERS } from './powers'
import type { Coord, PlacedShip, ShotResult, Side } from './types'
import { sameCoord } from './board'

/** Visual impact category for a landed projectile. */
export type ImpactKind = 'ship' | 'sand' | 'rock'

/**
 * A shot flies, then lands. A shot that sinks a ship lands with the sink explosion and has a third
 * phase: once the explosion has finished, the wreck settles into the sand while the sinking sound
 * plays.
 */
export type ShotAnimPhase = 'flight' | 'impact' | 'sinking'

/**
 * A worm strike plays in three phases: sand ripples run toward the line while the rumble builds
 * ('approach'), the screen shakes as the worm surfaces and sweeps the 3 cells with a roar
 * ('surface'), and it sinks back while the damage shows ('submerge'). A strike that sinks a ship
 * submerges with the sink explosion, then its wreck settles while the sinking sound plays
 * ('sinking').
 */
export type WormAnimPhase = 'approach' | 'surface' | 'submerge' | 'sinking'

/**
 * A special attack plays a cinematic beat (vignette, slow zoom and banner, with the stinger), a
 * charge-up (the thumper's rhythm pulses, or the warship arriving and its beam charging), the
 * strike itself (the worm erupting, or the beam sweeping), the impact on every cell, and, if it
 * sank a ship, the wreck settling while the sinking sound plays.
 */
export type PowerAnimPhase = 'cinematic' | 'charge' | 'strike' | 'impact' | 'sinking'

export type QueueSound =
  | 'launch'
  | 'maulaLaunch'
  | 'artilleryLaunch'
  | 'powerStinger'
  | 'thumperPulse'
  | 'thumperRoar'
  | 'thumperImpact'
  | 'lasgunCharge'
  | 'lasgunSweep'
  | 'lasgunSizzle'
  | 'powerUnlocked'
  | 'hit'
  | 'miss'
  | 'rock'
  | 'sinkExplosion'
  | 'sink'
  | 'wormWarning'
  | 'wormApproach'
  | 'wormAttack'
  | 'win'
  | 'lose'

/** A ship an animation sinks, on the board it sits on. */
export type SunkShip = { readonly side: Side; readonly id: string; readonly name: string }

/** Notice shown when the local player earns a special weapon charge (or hits the cap). */
export type SpecialReadyNotice = {
  readonly power: PowerId
  readonly charges: number
  /** True when the player already held POWER_MAX_CHARGES and the new charge was lost. */
  readonly full: boolean
}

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
      /** The shooter's weapon: a fast Maula dart or a slower artillery arc. */
      readonly weapon?: NormalWeaponId
      /** The ship this shot sinks, if any. */
      readonly sunk: readonly SunkShip[]
    }
  | {
      readonly kind: 'power'
      readonly id: number
      readonly by: Side
      /** The board the attack is aimed at (the shooter's opponent). */
      readonly target: Side
      readonly power: PowerId
      readonly center: Coord
      readonly area: readonly Coord[]
      /** New cells fired on the target board. They stay hidden until the impact phase. */
      readonly shots: readonly Coord[]
      readonly sinks: boolean
      /** Every ship the attack sinks, on either board, in the order they sank. */
      readonly sunk: readonly SunkShip[]
      /** False when the match ended before the attack could land: only the beat plays. */
      readonly landed: boolean
      readonly phase: PowerAnimPhase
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
      /** Empty sand the worm marks as a miss, revealed cell by cell as it sweeps past. */
      readonly marks: readonly Coord[]
      /** True if the strike sinks a ship: the sink explosion plays as the worm submerges. */
      readonly sinks: boolean
      /** Every ship the strike sinks, in the order they sank. */
      readonly sunk: readonly SunkShip[]
      readonly phase: WormAnimPhase
      /**
       * Line cells the worm has swept past so far. The surface phase plays one step per line cell,
       * and each step reveals one more cell (its hit or miss marker). Every cell is swept by
       * 'submerge'.
       */
      readonly swept: number
      /** The sign the worm turned away from because a ship sank on it. */
      readonly warned?: readonly Coord[]
    }
  | {
      /** A strike with no line clear of wrecks: the sign (if any) fades and nothing is hit. */
      readonly kind: 'worm-skip'
      readonly id: number
      readonly target: Side
      readonly warned: readonly Coord[] | null
    }
  | {
      readonly kind: 'special-ready'
      readonly id: number
      readonly power: PowerId
      readonly charges: number
      readonly full: boolean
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

/** Flight duration in milliseconds (within the 400–700 ms spec). A Maula dart flies this fast. */
export const FLIGHT_MS = 420
/** An artillery shell's slower, arcing flight. */
export const ARTILLERY_FLIGHT_MS = 640
/** Special attacks: the cinematic beat, the charge-up, the strike and the impact flash. */
export const POWER_CINEMATIC_MS = 900
export const POWER_CHARGE_MS = 1300
export const POWER_STRIKE_MS = 1000
export const POWER_IMPACT_MS = 600
/** Reduced motion: each power phase is a short flash with no zoom, shake or sweep. */
export const REDUCED_POWER_PHASE_MS = 250
export const IMPACT_MS = 220
/** Worm sign: the banner and tremor. */
export const WORM_WARNING_MS = 1000
/** Special-ready / charges-full banner duration (~2 seconds). */
export const SPECIAL_READY_MS = 2000
export const WORM_APPROACH_MS = 900
export const WORM_SURFACE_MS = 1100
export const WORM_SUBMERGE_MS = 500
export const GAME_OVER_MS = 280
/**
 * How long a sinking shot's impact lasts: the length of the sink explosion
 * (`SINK_EXPLOSION_SECONDS` in src/audio/synth.ts). The sinking sound starts when it ends, so the
 * two never overlap. Reduced motion keeps this gap, because it times sound, not motion.
 */
export const SINK_DELAY_MS = 1600
/** The sinking phase covers the wreck's 600 ms settle-into-sand transition (SunkReveal.css). */
export const SINKING_MS = 650

/** Reduced-motion durations: short flash instead of full projectile flight. */
export const REDUCED_FLIGHT_MS = 90
export const REDUCED_IMPACT_MS = 140
export const REDUCED_WORM_MS = 220
export const REDUCED_SPECIAL_READY_MS = 500
/** Reduced motion: a flash and one ripple ring per phase, with no shake or sweep. */
export const REDUCED_WORM_PHASE_MS = 250
export const REDUCED_GAME_OVER_MS = 140
export const REDUCED_SINKING_MS = 250

/** The bigger blast that plays when a shot, the worm or a special attack sinks a ship. */
export const SINK_EXPLOSION_SOUND: QueueSound = 'sinkExplosion'

export const SHOT_RESULT_SOUND: Readonly<Record<ShotResult, QueueSound>> = {
  miss: 'miss',
  rock: 'rock',
  hit: 'hit',
  sunk: SINK_EXPLOSION_SOUND,
}

/** Played when the sink explosion ends, together with the sunk reveal. */
export const SINKING_SOUND: QueueSound = 'sink'

export const SHOT_RESULT_IMPACT: Readonly<Record<ShotResult, ImpactKind>> = {
  miss: 'sand',
  rock: 'rock',
  hit: 'ship',
  sunk: 'ship',
}

/** Maps a resolved shot outcome to the impact sound played on landing. A sinking shot gets the sink explosion. */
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

/**
 * The length of a worm strike's whole current phase (all surface steps together), which the worm's
 * own CSS animation spans.
 */
export function wormPhaseMs(
  item: Extract<ShotQueueItem, { kind: 'worm-strike' }>,
  reducedMotion: boolean,
): number {
  if (item.phase === 'sinking') return reducedMotion ? REDUCED_SINKING_MS : SINKING_MS
  if (item.phase === 'submerge' && item.sinks) return SINK_DELAY_MS
  if (reducedMotion) return REDUCED_WORM_PHASE_MS
  if (item.phase === 'approach') return WORM_APPROACH_MS
  return item.phase === 'surface' ? WORM_SURFACE_MS : WORM_SUBMERGE_MS
}

/** One surface step: the phase split evenly over the line's cells, the last step taking the rest. */
function sweepStepMs(
  item: Extract<ShotQueueItem, { kind: 'worm-strike' }>,
  reducedMotion: boolean,
): number {
  const total = wormPhaseMs(item, reducedMotion)
  const steps = Math.max(1, item.line.length)
  const step = Math.round(total / steps)
  return item.swept < steps - 1 ? step : total - step * (steps - 1)
}

/** Changes whenever the active item needs a fresh timer: a new item, phase or worm sweep step. */
export function queueStepKey(item: ShotQueueItem | null): string | null {
  if (item === null) return null
  if (item.kind === 'worm-strike') return `${item.id}:${item.phase}:${item.swept}`
  return 'phase' in item ? `${item.id}:${item.phase}` : `${item.id}`
}

export function durationForItem(item: ShotQueueItem, reducedMotion: boolean): number {
  switch (item.kind) {
    case 'shot':
      if (item.phase === 'flight') {
        if (reducedMotion) return REDUCED_FLIGHT_MS
        return item.weapon === 'artillery' ? ARTILLERY_FLIGHT_MS : FLIGHT_MS
      }
      if (item.phase === 'sinking') return reducedMotion ? REDUCED_SINKING_MS : SINKING_MS
      if (item.result === 'sunk') return SINK_DELAY_MS
      return reducedMotion ? REDUCED_IMPACT_MS : IMPACT_MS
    case 'worm-warning':
    case 'worm-skip':
      return reducedMotion ? REDUCED_WORM_MS : WORM_WARNING_MS
    case 'special-ready':
      return reducedMotion ? REDUCED_SPECIAL_READY_MS : SPECIAL_READY_MS
    case 'worm-strike':
      if (item.phase === 'sinking') return reducedMotion ? REDUCED_SINKING_MS : SINKING_MS
      // The sinking sound waits for the sink explosion, as after a sinking shot.
      if (item.phase === 'submerge' && item.sinks) return SINK_DELAY_MS
      if (item.phase === 'surface') return sweepStepMs(item, reducedMotion)
      return wormPhaseMs(item, reducedMotion)
    case 'power':
      if (item.phase === 'sinking') return reducedMotion ? REDUCED_SINKING_MS : SINKING_MS
      // Like a sinking shot, the sinking sound waits for the sink explosion to finish.
      if (item.phase === 'impact' && item.sinks) return SINK_DELAY_MS
      if (reducedMotion) return REDUCED_POWER_PHASE_MS
      if (item.phase === 'cinematic') return POWER_CINEMATIC_MS
      if (item.phase === 'charge') return POWER_CHARGE_MS
      return item.phase === 'strike' ? POWER_STRIKE_MS : POWER_IMPACT_MS
    case 'game-over':
      return reducedMotion ? REDUCED_GAME_OVER_MS : GAME_OVER_MS
  }
}

/**
 * How long the worm layer's animation for this item runs. A kill holds the submerge phase for the
 * sink explosion, but the worm still dives back under in its usual time.
 */
export function wormAnimationMs(item: ShotQueueItem, reducedMotion: boolean): number {
  if (item.kind !== 'worm-strike') return durationForItem(item, reducedMotion)
  if (item.phase === 'submerge') return reducedMotion ? REDUCED_WORM_PHASE_MS : WORM_SUBMERGE_MS
  // The surface phase plays one queue step per swept cell; the worm's animation spans all of them.
  return wormPhaseMs(item, reducedMotion)
}

const LAUNCH_SOUND: Readonly<Record<NormalWeaponId, QueueSound>> = {
  maula: 'maulaLaunch',
  artillery: 'artilleryLaunch',
}

/** The sound each power phase starts with. */
export const POWER_SOUNDS: Readonly<
  Record<PowerId, Readonly<Record<'charge' | 'strike' | 'impact', QueueSound>>>
> = {
  thumper: { charge: 'thumperPulse', strike: 'thumperRoar', impact: 'thumperImpact' },
  lasgun: { charge: 'lasgunCharge', strike: 'lasgunSweep', impact: 'lasgunSizzle' },
}

type LaterPowerPhase = Exclude<PowerAnimPhase, 'cinematic'>

const NEXT_POWER_PHASE: Readonly<Record<PowerAnimPhase, LaterPowerPhase | null>> = {
  cinematic: 'charge',
  charge: 'strike',
  strike: 'impact',
  impact: 'sinking',
  sinking: null,
}

function nextPowerPhase(item: Extract<ShotQueueItem, { kind: 'power' }>): LaterPowerPhase | null {
  if (!item.landed) return null
  const next = NEXT_POWER_PHASE[item.phase]
  return next === 'sinking' && !item.sinks ? null : next
}

function startSoundFor(item: ShotQueueItem): QueueSound | null {
  switch (item.kind) {
    case 'shot':
      return item.weapon ? LAUNCH_SOUND[item.weapon] : 'launch'
    case 'power':
      return 'powerStinger'
    case 'worm-warning':
      return 'wormWarning'
    case 'worm-strike':
      return 'wormApproach'
    case 'worm-skip':
      return null
    case 'special-ready':
      return 'powerUnlocked'
    case 'game-over':
      return item.winner === 'player' ? 'win' : 'lose'
  }
}

const sunkShip = (side: Side, ship: PlacedShip): SunkShip => ({
  side,
  id: ship.id,
  name: ship.name,
})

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
        ...(event.weapon ? { weapon: event.weapon } : {}),
        sunk:
          event.result === 'sunk' && event.ship
            ? [sunkShip(event.by === 'player' ? 'ai' : 'player', event.ship)]
            : [],
      }
    case 'power':
      return {
        kind: 'power',
        id,
        by: event.by,
        target: event.by === 'player' ? 'ai' : 'player',
        power: event.power,
        center: event.target.coord,
        area: event.area,
        shots: event.shots.map((s) => s.coord),
        sinks: event.sunk.length > 0,
        sunk: event.sunk.map((s) => sunkShip(s.side, s.ship)),
        landed: event.landed,
        phase: 'cinematic',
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
        marks: event.marks,
        sinks: event.sunk.length > 0,
        sunk: event.sunk.map((s) => sunkShip(s.side, s.ship)),
        phase: 'approach',
        swept: 0,
        ...(event.warned ? { warned: event.warned } : {}),
      }
    case 'worm-skip':
      return { kind: 'worm-skip', id, target: event.target, warned: event.warned }
    case 'game-over':
      return { kind: 'game-over', id, winner: event.winner }
  }
}

/**
 * Builds the local player's special-ready notice for a completed move, or null if the move did not
 * earn a charge, ended the match, or was made by the opponent.
 */
export function specialReadyForMove(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
): SpecialReadyNotice | null {
  if (after.phase === 'over') return null
  if (!events.some((e) => e.type === 'shot' && e.by === 'player')) return null
  if (after.moves.player === before.moves.player) return null
  if (!chargeEarned(after.moves.player)) return null
  return {
    power: powerOf(after, 'player'),
    charges: after.charges.player,
    full: before.charges.player >= POWER_MAX_CHARGES,
  }
}

/**
 * Enqueues resolved game events in FIFO order, followed by an optional special-ready notice
 * (so a worm-warning banner in the same move always plays before the special-ready banner).
 * If the queue is idle, activates the first item immediately and returns its start sound.
 * If an item is already active, appends everything to `pending` so animations never overlap.
 */
export function enqueueEvents(
  queue: ShotQueueState,
  events: readonly GameEvent[],
  notice: SpecialReadyNotice | null = null,
): QueueStep {
  if (events.length === 0 && !notice) return { state: queue, sound: null }
  let nextId = queue.nextId
  const incoming: ShotQueueItem[] = events.map((ev) => toQueueItem(ev, nextId++))
  if (notice) {
    incoming.push({ kind: 'special-ready', id: nextId++, ...notice })
  }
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
 * A shot in `'flight'` transitions to `'impact'` and emits its landing sound (the sink explosion if
 * it sinks a ship). A sinking shot then moves from `'impact'` to `'sinking'` and emits the sinking
 * sound. A worm strike moves from `'approach'` to `'surface'` (attack roar) to `'submerge'` (the
 * sink explosion if it sank a ship) and then, if it did, to `'sinking'` (sinking sound). A special
 * attack that sinks a ship lands with the sink explosion instead of its own impact sound. Any other
 * active item completes and promotes the next pending item.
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
  if (active.kind === 'worm-strike' && active.phase === 'approach') {
    return {
      state: { active: { ...active, phase: 'surface', swept: 0 }, pending, nextId },
      sound: 'wormAttack',
    }
  }
  if (active.kind === 'worm-strike' && active.phase === 'surface') {
    // One step per line cell; the marked cells make no sound of their own.
    const swept = active.swept + 1
    if (swept < active.line.length) {
      return { state: { active: { ...active, swept }, pending, nextId }, sound: null }
    }
    return {
      state: { active: { ...active, phase: 'submerge', swept }, pending, nextId },
      sound: active.sinks ? SINK_EXPLOSION_SOUND : null,
    }
  }
  if (active.kind === 'worm-strike' && active.phase === 'submerge' && active.sinks) {
    return {
      state: { active: { ...active, phase: 'sinking' }, pending, nextId },
      sound: SINKING_SOUND,
    }
  }
  if (active.kind === 'power') {
    const phase = nextPowerPhase(active)
    if (phase) {
      return {
        state: { active: { ...active, phase }, pending, nextId },
        sound:
          phase === 'sinking'
            ? SINKING_SOUND
            : phase === 'impact' && active.sinks
              ? SINK_EXPLOSION_SOUND
              : POWER_SOUNDS[active.power][phase],
      }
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
  item.kind === 'worm-strike' &&
  item.target === target &&
  (item.phase === 'approach' || item.phase === 'surface')

/**
 * True while a queued worm strike on `target` will damage or mark `coord` but has not swept past
 * it yet: the strike is queued or approaching, or surfacing and not yet at that cell.
 */
export function isWormHitPending(queue: ShotQueueState, target: Side, coord: Coord): boolean {
  return queuedItems(queue).some((item) => {
    if (!isStrikeUnswept(item, target) || item.kind !== 'worm-strike') return false
    if (![...item.hits, ...item.marks].some((cell) => sameCoord(cell, coord))) return false
    if (item.phase === 'approach') return true
    return item.line.findIndex((cell) => sameCoord(cell, coord)) >= item.swept
  })
}

/** A special attack whose impact has not landed yet (still in its beat, charge or strike). */
const isPowerUnlanded = (item: ShotQueueItem): boolean =>
  item.kind === 'power' &&
  (item.phase === 'cinematic' || item.phase === 'charge' || item.phase === 'strike')

/**
 * True while a queued special attack will change `coord` on `side`'s board but has not landed yet:
 * a new shot on the attacked board.
 */
export function isPowerCellPending(queue: ShotQueueState, side: Side, coord: Coord): boolean {
  return queuedItems(queue).some(
    (item) =>
      item.kind === 'power' &&
      isPowerUnlanded(item) &&
      item.target === side &&
      item.shots.some((cell) => sameCoord(cell, coord)),
  )
}

/** The special attack currently playing, if any. */
export function activePower(
  queue: ShotQueueState,
): Extract<ShotQueueItem, { kind: 'power' }> | null {
  return queue.active?.kind === 'power' ? queue.active : null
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
  const strike = items.find(
    (item) =>
      isStrikeUnswept(item, target) || (item.kind === 'worm-skip' && item.target === target),
  )
  // A sign the worm turns away from, or that fades, stays up until that item plays.
  if (strike?.kind === 'worm-skip') return strike === queue.active ? null : strike.warned
  if (strike?.kind === 'worm-strike') {
    return strike !== queue.active && strike.warned ? strike.warned : strike.line
  }
  const warningQueued = queue.pending.some(
    (item) => item.kind === 'worm-warning' && item.target === target,
  )
  return warningQueued ? null : sign
}

/**
 * The battle screen's turn label: whose turn it is, or what the playing animation is. A special
 * is marked as the enemy's when the AI fired it.
 */
export function turnLabel(
  queue: ShotQueueState,
  { canFire, over }: { canFire: boolean; over: boolean },
): string {
  if (canFire) return 'Your turn.'
  if (over) return ''
  const { active } = queue
  if (active?.kind === 'power')
    return `${active.by === 'player' ? '' : 'Enemy '}${POWERS[active.power].name}!`
  if (active?.kind === 'worm-warning') return 'Worm sign!'
  if (active?.kind === 'worm-strike') return 'The worm rises…'
  if (active?.kind === 'worm-skip') return 'The worm finds nothing…'
  if (active?.kind === 'special-ready')
    return active.full ? 'Charges full.' : 'Special weapon ready!'
  if (active?.kind === 'shot' && active.phase === 'flight') {
    return active.by === 'player' ? 'Shot in flight…' : 'Incoming fire…'
  }
  return 'Enemy is aiming…'
}
