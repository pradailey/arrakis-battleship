import { describe, expect, it } from 'vitest'
import { randomFleet } from './board'
import { FLEET } from './fleet'
import type { GameEvent } from './game'
import { aiFire, newGame, playerFire, playerPower } from './game'
import { createRng } from './rng'
import {
  advanceQueue,
  createShotQueue,
  durationForItem,
  queueStepKey,
  enqueueEvents,
  FLIGHT_MS,
  impactForResult,
  isCoordInFlight,
  isInputLocked,
  isQueueBusy,
  IMPACT_MS,
  REDUCED_FLIGHT_MS,
  REDUCED_SINKING_MS,
  REDUCED_SPECIAL_READY_MS,
  SINK_DELAY_MS,
  SINKING_MS,
  SINKING_SOUND,
  shotSoundFor,
  SPECIAL_READY_MS,
  specialReadyForMove,
  turnLabel,
  isWormHitPending,
  REDUCED_WORM_MS,
  REDUCED_WORM_PHASE_MS,
  shownWormSign,
  WORM_APPROACH_MS,
  WORM_SUBMERGE_MS,
  wormAnimationMs,
  WORM_SURFACE_MS,
  WORM_WARNING_MS,
} from './shotQueue'
import type { QueueSound, QueueStep, ShotQueueState } from './shotQueue'
import { unplayedEvents } from './sunkReveal'

const shot = (
  by: 'player' | 'ai',
  r: number,
  c: number,
  result: 'miss' | 'hit' | 'sunk' | 'rock',
): GameEvent => ({ type: 'shot', by, coord: { r, c }, result })

describe('shotQueue', () => {
  it('maps each shot result to the right impact type (ship, sand, rock)', () => {
    expect(impactForResult('hit')).toBe('ship')
    expect(impactForResult('sunk')).toBe('ship')
    expect(impactForResult('miss')).toBe('sand')
    expect(impactForResult('rock')).toBe('rock')
  })

  it('maps each shot result (hit, miss, rock, sunk) to its impact sound', () => {
    expect(shotSoundFor('hit')).toBe('hit')
    expect(shotSoundFor('miss')).toBe('miss')
    expect(shotSoundFor('rock')).toBe('rock')
    // A sinking shot lands with the bigger sink explosion; the sinking sound follows in its own phase.
    expect(shotSoundFor('sunk')).toBe('sinkExplosion')
    expect(shotSoundFor('sunk')).not.toBe(shotSoundFor('hit'))
    expect(SINKING_SOUND).toBe('sink')
  })

  it('processes a shot as flight (launch sound) -> impact (result sound) -> idle', () => {
    const q0 = createShotQueue()
    expect(isQueueBusy(q0)).toBe(false)

    const s1 = enqueueEvents(q0, [shot('player', 2, 3, 'rock')])
    expect(s1.sound).toBe('launch')
    expect(s1.state.active).toMatchObject({
      kind: 'shot',
      by: 'player',
      target: 'ai',
      coord: { r: 2, c: 3 },
      result: 'rock',
      impact: 'rock',
      phase: 'flight',
    })
    expect(isQueueBusy(s1.state)).toBe(true)
    expect(isCoordInFlight(s1.state, 'ai', { r: 2, c: 3 })).toBe(true)

    const s2 = advanceQueue(s1.state)
    expect(s2.sound).toBe('rock')
    expect(s2.state.active).toMatchObject({ kind: 'shot', phase: 'impact', impact: 'rock' })
    expect(isCoordInFlight(s2.state, 'ai', { r: 2, c: 3 })).toBe(false)

    const s3 = advanceQueue(s2.state)
    expect(s3.sound).toBeNull()
    expect(s3.state.active).toBeNull()
    expect(isQueueBusy(s3.state)).toBe(false)
  })

  it('never overlaps shots: enqueuing while active appends to pending in FIFO order', () => {
    const q0 = createShotQueue()
    const s1 = enqueueEvents(q0, [shot('player', 0, 0, 'miss')])
    const s2 = enqueueEvents(s1.state, [shot('ai', 4, 5, 'hit')])

    // Still on the first shot; second shot is waiting in pending without playing launch yet.
    expect(s2.sound).toBeNull()
    expect(s2.state.active).toMatchObject({ kind: 'shot', by: 'player', coord: { r: 0, c: 0 } })
    expect(s2.state.pending).toHaveLength(1)
    expect(s2.state.pending[0]).toMatchObject({ kind: 'shot', by: 'ai', coord: { r: 4, c: 5 } })
    expect(isCoordInFlight(s2.state, 'player', { r: 4, c: 5 })).toBe(true)

    // First shot lands -> sand impact sound.
    const s3 = advanceQueue(s2.state)
    expect(s3.sound).toBe('miss')
    expect(s3.state.active).toMatchObject({ by: 'player', phase: 'impact', impact: 'sand' })

    // First shot finishes -> second shot launches.
    const s4 = advanceQueue(s3.state)
    expect(s4.sound).toBe('launch')
    expect(s4.state.active).toMatchObject({
      by: 'ai',
      target: 'player',
      coord: { r: 4, c: 5 },
      phase: 'flight',
      impact: 'ship',
    })
    expect(s4.state.pending).toHaveLength(0)

    // Second shot lands -> ship hit sound.
    const s5 = advanceQueue(s4.state)
    expect(s5.sound).toBe('hit')
    expect(s5.state.active).toMatchObject({ by: 'ai', phase: 'impact', impact: 'ship' })

    // Second shot finishes -> queue idle.
    const s6 = advanceQueue(s5.state)
    expect(s6.sound).toBeNull()
    expect(s6.state.active).toBeNull()
  })

  it('preserves FIFO order across shot, worm-strike, and game-over events', () => {
    const events: GameEvent[] = [
      shot('ai', 1, 1, 'sunk'),
      {
        type: 'worm-strike',
        marks: [],
        by: 'player',
        target: 'ai',
        line: [
          { r: 5, c: 0 },
          { r: 5, c: 1 },
          { r: 5, c: 2 },
        ],
        hits: [],
        sunk: [],
      },
      { type: 'game-over', winner: 'ai' },
    ]
    const sounds: (string | null)[] = []
    const phases: string[] = []

    let step = enqueueEvents(createShotQueue(), events)
    while (step.state.active) {
      sounds.push(step.sound)
      const a = step.state.active
      phases.push(
        a.kind === 'shot'
          ? `shot:${a.phase}:${a.impact}`
          : a.kind === 'worm-strike'
            ? `worm:${a.phase}`
            : a.kind,
      )
      step = advanceQueue(step.state)
    }

    expect(phases).toEqual([
      'shot:flight:ship',
      'shot:impact:ship',
      'shot:sinking:ship',
      'worm:approach',
      // One surface step per line cell, as the worm sweeps them.
      'worm:surface',
      'worm:surface',
      'worm:surface',
      'worm:submerge',
      'game-over',
    ])
    // The sweep plays no sound per cell: only the worm's own approach and attack.
    expect(sounds).toEqual([
      'launch',
      'sinkExplosion',
      'sink',
      'wormApproach',
      'wormAttack',
      null,
      null,
      null,
      'lose',
    ])
  })

  it('locks input during flight, impact, worm events, and AI turn, then unlocks on idle player turn', () => {
    const empty = createShotQueue()
    expect(isInputLocked(empty, 'player-turn')).toBe(false)
    expect(isInputLocked(empty, 'ai-turn')).toBe(true)
    expect(isInputLocked(empty, 'over')).toBe(true)

    const flying = enqueueEvents(empty, [
      shot('ai', 3, 3, 'miss'),
      { type: 'worm-warning', by: 'ai', target: 'player', line: [{ r: 0, c: 0 }] },
    ]).state
    // Even though game logic already advanced to player-turn, input stays locked while animating.
    expect(isInputLocked(flying, 'player-turn')).toBe(true)

    const impact = advanceQueue(flying).state
    expect(isInputLocked(impact, 'player-turn')).toBe(true)

    const worm = advanceQueue(impact).state
    expect(isInputLocked(worm, 'player-turn')).toBe(true)

    const idle = advanceQueue(worm).state
    expect(isInputLocked(idle, 'player-turn')).toBe(false)
  })

  it('uses 400-700 ms flight duration normally and a short flash under reduced motion', () => {
    expect(FLIGHT_MS).toBeGreaterThanOrEqual(400)
    expect(FLIGHT_MS).toBeLessThanOrEqual(700)
    expect(REDUCED_FLIGHT_MS).toBeLessThan(200)

    const active = enqueueEvents(createShotQueue(), [shot('player', 0, 0, 'hit')]).state.active!
    expect(durationForItem(active, false)).toBe(FLIGHT_MS)
    expect(durationForItem(active, true)).toBe(REDUCED_FLIGHT_MS)
  })
})

/** Plays the queue to idle on a fake clock, the way useShotQueue does, and logs every sound. */
/** Advances `q` until its active worm strike reaches `phase`. */
function toPhase(q: ShotQueueState, phase: string): ShotQueueState {
  let next = q
  while (next.active && !(next.active.kind === 'worm-strike' && next.active.phase === phase)) {
    next = advanceQueue(next).state
  }
  return next
}

function playOut(events: readonly GameEvent[], reducedMotion = false) {
  const log: { at: number; sound: QueueSound }[] = []
  let clock = 0
  const record = (step: QueueStep): ShotQueueState => {
    if (step.sound) log.push({ at: clock, sound: step.sound })
    return step.state
  }
  let q = record(enqueueEvents(createShotQueue(), events))
  while (q.active) {
    clock += durationForItem(q.active, reducedMotion)
    q = record(advanceQueue(q))
  }
  return { log, endedAt: clock }
}

describe('hit and sink sound sequence', () => {
  it('a hit plays the launch, then one explosion when the shot lands', () => {
    const { log, endedAt } = playOut([shot('player', 0, 0, 'hit')])
    expect(log).toEqual([
      { at: 0, sound: 'launch' },
      { at: FLIGHT_MS, sound: 'hit' },
    ])
    expect(endedAt).toBe(FLIGHT_MS + IMPACT_MS)
  })

  it('a sinking hit plays the sink explosion first, then the sinking sound once it ends', () => {
    const { log, endedAt } = playOut([shot('player', 0, 0, 'sunk')])
    expect(log).toEqual([
      { at: 0, sound: 'launch' },
      { at: FLIGHT_MS, sound: 'sinkExplosion' },
      { at: FLIGHT_MS + SINK_DELAY_MS, sound: 'sink' },
    ])
    expect(endedAt).toBe(FLIGHT_MS + SINK_DELAY_MS + SINKING_MS)
  })

  it('keeps the explosion-to-sinking gap under reduced motion, and shortens only the visuals', () => {
    const { log, endedAt } = playOut([shot('ai', 4, 4, 'sunk')], true)
    expect(log.map((e) => e.sound)).toEqual(['launch', 'sinkExplosion', 'sink'])
    expect(log[2]!.at - log[1]!.at).toBe(SINK_DELAY_MS)
    expect(endedAt - log[2]!.at).toBe(REDUCED_SINKING_MS)
  })

  it('keeps input locked while the wreck is sinking', () => {
    let q = enqueueEvents(createShotQueue(), [shot('ai', 1, 1, 'sunk')]).state
    q = advanceQueue(advanceQueue(q).state).state
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'sinking' })
    expect(isInputLocked(q, 'player-turn')).toBe(true)
    expect(advanceQueue(q).state.active).toBeNull()
  })

  it('rapid fire never overlaps impact sounds: each one waits for the previous shot to finish', () => {
    const volley = [
      shot('player', 0, 0, 'sunk'),
      shot('ai', 0, 0, 'hit'),
      shot('player', 0, 1, 'hit'),
      shot('ai', 0, 1, 'sunk'),
      shot('player', 0, 2, 'sunk'),
    ]
    // Enqueued one by one while busy, as rapid turns do: only the first returns a sound.
    let q = createShotQueue()
    const starts = volley.map((ev) => {
      const step = enqueueEvents(q, [ev])
      q = step.state
      return step.sound
    })
    expect(starts).toEqual(['launch', null, null, null, null])

    const { log } = playOut(volley)
    expect(log.map((e) => e.sound)).toEqual([
      ...['launch', 'sinkExplosion', 'sink'],
      ...['launch', 'hit'],
      ...['launch', 'hit'],
      ...['launch', 'sinkExplosion', 'sink'],
      ...['launch', 'sinkExplosion', 'sink'],
    ])
    const at = (sound: QueueSound) => log.filter((e) => e.sound === sound).map((e) => e.at)
    const gaps = (times: number[]) => times.slice(1).map((t, i) => t - times[i]!)
    // Explosions are at least a flight and an impact apart; sinking sounds a whole turn apart.
    const blasts = [...at('hit'), ...at('sinkExplosion')].sort((a, b) => a - b)
    expect(Math.min(...gaps(blasts))).toBeGreaterThanOrEqual(FLIGHT_MS + IMPACT_MS)
    expect(Math.min(...gaps(at('sink')))).toBeGreaterThan(FLIGHT_MS + SINK_DELAY_MS)
    // Every sinking sound comes a full sink explosion after the blast before it.
    for (const t of at('sink')) {
      const blastBefore = Math.max(...blasts.filter((h) => h < t))
      expect(at('sinkExplosion')).toContain(blastBefore)
      expect(t - blastBefore).toBe(SINK_DELAY_MS)
    }
  })
})

describe('worm in the queue', () => {
  const line = [
    { r: 4, c: 2 },
    { r: 4, c: 3 },
    { r: 4, c: 4 },
  ]
  const o = {
    id: 'o',
    name: 'Ornithopter',
    size: 2,
    origin: { r: 4, c: 3 },
    orientation: 'h' as const,
  }
  const warning: GameEvent = { type: 'worm-warning', by: 'ai', target: 'player', line }
  const strike = (sinks: boolean): GameEvent => ({
    type: 'worm-strike',
    marks: [],
    by: 'ai',
    target: 'player',
    line,
    hits: [
      { side: 'player', coord: { r: 4, c: 3 }, ship: o },
      { side: 'player', coord: { r: 4, c: 4 }, ship: o },
    ],
    sunk: sinks ? [{ side: 'player', ship: o }] : [],
  })

  it('plays sign, approach rumble, surfacing roar and submerge, with input locked throughout', () => {
    const { log, endedAt } = playOut([warning, shot('player', 0, 0, 'miss'), strike(true)])
    expect(log.map((e) => e.sound)).toEqual([
      'wormWarning',
      'launch',
      'miss',
      'wormApproach',
      'wormAttack',
      'sinkExplosion',
      'sink',
    ])
    const wormAt = (sound: QueueSound) => log.find((e) => e.sound === sound)!.at
    expect(wormAt('wormAttack') - wormAt('wormApproach')).toBe(WORM_APPROACH_MS)
    // The worm's kill gets the sink explosion as it submerges, then the sand once that ends.
    expect(wormAt('sinkExplosion') - wormAt('wormAttack')).toBe(WORM_SURFACE_MS)
    expect(wormAt('sink') - wormAt('sinkExplosion')).toBe(SINK_DELAY_MS)
    expect(endedAt - wormAt('sink')).toBe(SINKING_MS)

    const quiet = playOut([strike(false)])
    expect(quiet.log.map((e) => e.sound)).toEqual(['wormApproach', 'wormAttack'])
    expect(quiet.endedAt).toBe(WORM_APPROACH_MS + WORM_SURFACE_MS + WORM_SUBMERGE_MS)

    let q = enqueueEvents(createShotQueue(), [strike(false)]).state
    for (const [phase, swept] of [
      ['approach', 0],
      ['surface', 0],
      ['surface', 1],
      ['surface', 2],
      ['submerge', 3],
    ] as const) {
      expect(q.active).toMatchObject({ kind: 'worm-strike', phase, swept })
      expect(isInputLocked(q, 'player-turn')).toBe(true)
      q = advanceQueue(q).state
    }
    expect(isInputLocked(q, 'player-turn')).toBe(false)
  })

  it('caps the submerge animation at WORM_SUBMERGE_MS even when a kill holds the phase for the sink explosion (BUG-F15-6)', () => {
    let q = enqueueEvents(createShotQueue(), [strike(true)]).state
    while (!(q.active?.kind === 'worm-strike' && q.active.phase === 'submerge')) {
      q = advanceQueue(q).state
    }
    const submerge = q.active!
    expect(durationForItem(submerge, false)).toBe(SINK_DELAY_MS)
    expect(wormAnimationMs(submerge, false)).toBe(WORM_SUBMERGE_MS)
    expect(wormAnimationMs(submerge, true)).toBe(REDUCED_WORM_PHASE_MS)
    const quiet = enqueueEvents(createShotQueue(), [strike(false)]).state.active!
    expect(wormAnimationMs(quiet, false)).toBe(WORM_APPROACH_MS)
    // The surface phase runs as one queue step per cell, but the worm animates across all of them.
    const surface = advanceQueue(enqueueEvents(createShotQueue(), [strike(false)]).state).state
      .active!
    expect(durationForItem(surface, false)).toBeLessThan(WORM_SURFACE_MS)
    expect(wormAnimationMs(surface, false)).toBe(WORM_SURFACE_MS)
    const sign = enqueueEvents(createShotQueue(), [warning]).state.active!
    expect(wormAnimationMs(sign, false)).toBe(WORM_WARNING_MS)
  })

  it('gives every sweep step its own timer key, so the hook re-arms its timer per cell', () => {
    let q = enqueueEvents(createShotQueue(), [strike(false)]).state
    const keys: (string | null)[] = []
    while (q.active) {
      keys.push(queueStepKey(q.active))
      q = advanceQueue(q).state
    }
    expect(keys).toHaveLength(5)
    expect(new Set(keys).size).toBe(keys.length)
    expect(queueStepKey(null)).toBeNull()
  })

  it('times the full animation, and a much shorter flash-and-ripple under reduced motion', () => {
    const full = playOut([warning, strike(false)])
    const reduced = playOut([warning, strike(false)], true)
    expect(full.endedAt).toBe(
      WORM_WARNING_MS + WORM_APPROACH_MS + WORM_SURFACE_MS + WORM_SUBMERGE_MS,
    )
    expect(reduced.endedAt).toBe(REDUCED_WORM_MS + 3 * REDUCED_WORM_PHASE_MS)
    expect(reduced.endedAt * 3).toBeLessThan(full.endedAt)
    expect(reduced.log.map((e) => e.sound)).toEqual(full.log.map((e) => e.sound))
  })

  it('hides the cells the worm hits until it has swept them, and only on its target board', () => {
    let q = enqueueEvents(createShotQueue(), [shot('player', 9, 9, 'miss'), strike(false)]).state
    const hidden = () => isWormHitPending(q, 'player', { r: 4, c: 3 })
    expect(hidden()).toBe(true)
    expect(isWormHitPending(q, 'ai', { r: 4, c: 3 })).toBe(false)
    expect(isWormHitPending(q, 'player', { r: 4, c: 2 })).toBe(false)
    q = advanceQueue(advanceQueue(q).state).state
    expect(q.active).toMatchObject({ phase: 'approach' })
    expect(hidden()).toBe(true)
    q = advanceQueue(q).state
    expect(hidden()).toBe(true)
    q = toPhase(q, 'submerge')
    expect(hidden()).toBe(false)
  })

  it('reveals each hit and each marked empty cell as the worm sweeps past it, one per step', () => {
    const marked: GameEvent = {
      ...(strike(false) as Extract<GameEvent, { type: 'worm-strike' }>),
      marks: [{ r: 4, c: 2 }],
    }
    let q = enqueueEvents(createShotQueue(), [marked]).state
    const pending = () => line.map((cell) => isWormHitPending(q, 'player', cell))
    expect(q.active).toMatchObject({ phase: 'approach' })
    expect(pending()).toEqual([true, true, true])
    q = advanceQueue(q).state
    expect(q.active).toMatchObject({ phase: 'surface', swept: 0 })
    expect(pending()).toEqual([true, true, true])
    q = advanceQueue(q).state
    expect(pending()).toEqual([false, true, true])
    q = advanceQueue(q).state
    expect(pending()).toEqual([false, false, true])
    q = advanceQueue(q).state
    expect(q.active).toMatchObject({ phase: 'submerge' })
    expect(pending()).toEqual([false, false, false])
  })

  it('splits the surface phase over the line cells without changing its length', () => {
    const marked: GameEvent = {
      ...(strike(false) as Extract<GameEvent, { type: 'worm-strike' }>),
      marks: [{ r: 4, c: 2 }],
    }
    for (const reduced of [false, true]) {
      let q = advanceQueue(enqueueEvents(createShotQueue(), [marked]).state).state
      let total = 0
      while (q.active?.kind === 'worm-strike' && q.active.phase === 'surface') {
        total += durationForItem(q.active, reduced)
        q = advanceQueue(q).state
      }
      expect(total).toBe(reduced ? REDUCED_WORM_PHASE_MS : WORM_SURFACE_MS)
    }
  })

  it('draws worm sign on the right board from when its banner plays until the worm sweeps it', () => {
    let q = enqueueEvents(createShotQueue(), [shot('ai', 0, 0, 'miss'), warning]).state
    // The sign is in the game state, but its warning has not played yet.
    expect(shownWormSign(q, line, 'player')).toBeNull()
    q = advanceQueue(advanceQueue(q).state).state
    expect(q.active?.kind).toBe('worm-warning')
    expect(shownWormSign(q, line, 'player')).toEqual(line)
    expect(shownWormSign(q, null, 'ai')).toBeNull()
    q = advanceQueue(q).state
    expect(shownWormSign(q, line, 'player')).toEqual(line)

    // The strike clears the sign from the game state at once, but the ring stays until the sweep.
    q = enqueueEvents(q, [strike(false)]).state
    expect(shownWormSign(q, null, 'player')).toEqual(line)
    q = toPhase(q, 'submerge')
    expect(shownWormSign(q, null, 'player')).toBeNull()
  })

  it('keeps the warned sign up until a worm that turned away rises, then shows its new line', () => {
    const newLine = [
      { r: 8, c: 0 },
      { r: 8, c: 1 },
      { r: 8, c: 2 },
    ]
    const turned: GameEvent = {
      type: 'worm-strike',
      marks: [],
      by: 'ai',
      target: 'player',
      line: newLine,
      hits: [],
      sunk: [],
      warned: line,
    }
    let q = enqueueEvents(createShotQueue(), [shot('ai', 4, 3, 'sunk'), turned]).state
    expect(shownWormSign(q, null, 'player')).toEqual(line)
    while (q.active?.kind !== 'worm-strike') q = advanceQueue(q).state
    expect(q.active).toMatchObject({ phase: 'approach', warned: line, line: newLine })
    expect(shownWormSign(q, null, 'player')).toEqual(newLine)
    expect(turnLabel(q, { canFire: false, over: false })).toBe('The worm rises…')
  })

  it('plays a skipped strike silently with input locked, fading the sign as it plays', () => {
    const skip: GameEvent = { type: 'worm-skip', by: 'ai', target: 'player', warned: line }
    const { log, endedAt } = playOut([shot('ai', 0, 0, 'miss'), skip])
    expect(log.map((e) => e.sound)).toEqual(['launch', 'miss'])
    expect(endedAt).toBe(FLIGHT_MS + IMPACT_MS + WORM_WARNING_MS)

    let q = enqueueEvents(createShotQueue(), [shot('ai', 0, 0, 'miss'), skip]).state
    expect(shownWormSign(q, null, 'player')).toEqual(line)
    while (q.active?.kind !== 'worm-skip') q = advanceQueue(q).state
    expect(shownWormSign(q, null, 'player')).toBeNull()
    expect(isInputLocked(q, 'player-turn')).toBe(true)
    expect(turnLabel(q, { canFire: false, over: false })).toBe('The worm finds nothing…')
    expect(isInputLocked(advanceQueue(q).state, 'player-turn')).toBe(false)

    const noSign: GameEvent = { type: 'worm-skip', by: 'ai', target: 'player', warned: null }
    expect(
      shownWormSign(enqueueEvents(createShotQueue(), [noSign]).state, null, 'player'),
    ).toBeNull()
  })
})

describe('turnLabel', () => {
  const power = (by: 'player' | 'ai', power: 'thumper' | 'lasgun'): ShotQueueState => ({
    active: {
      kind: 'power',
      id: 1,
      by,
      target: by === 'player' ? 'ai' : 'player',
      power,
      center: { r: 4, c: 4 },
      area: [{ r: 4, c: 4 }],
      shots: [{ r: 4, c: 4 }],
      sinks: false,
      sunk: [],
      landed: true,
      phase: 'cinematic',
    },
    pending: [],
    nextId: 2,
  })
  const busy = { canFire: false, over: false }

  it("marks the enemy's special as the enemy's, and yours without a prefix", () => {
    expect(turnLabel(power('player', 'thumper'), busy)).toBe('Thumper Strike!')
    expect(turnLabel(power('ai', 'thumper'), busy)).toBe('Enemy Thumper Strike!')
    expect(turnLabel(power('player', 'lasgun'), busy)).toBe('Lasgun Strike!')
    expect(turnLabel(power('ai', 'lasgun'), busy)).toBe('Enemy Lasgun Strike!')
  })

  it('names the turn, the flight, the worm and the finished match', () => {
    const shot = (by: 'player' | 'ai') =>
      enqueueEvents(createShotQueue(), [
        { type: 'shot', by, coord: { r: 0, c: 0 }, result: 'miss' },
      ]).state
    expect(turnLabel(createShotQueue(), { canFire: true, over: false })).toBe('Your turn.')
    expect(turnLabel(createShotQueue(), { canFire: false, over: true })).toBe('')
    expect(turnLabel(shot('player'), busy)).toBe('Shot in flight…')
    expect(turnLabel(shot('ai'), busy)).toBe('Incoming fire…')
    expect(turnLabel(createShotQueue(), busy)).toBe('Enemy is aiming…')
    const line = [{ r: 0, c: 0 }]
    const warn = enqueueEvents(createShotQueue(), [
      { type: 'worm-warning', by: 'ai', target: 'player', line },
    ]).state
    expect(turnLabel(warn, busy)).toBe('Worm sign!')
  })
})

describe('sink effects for every cause', () => {
  const hull = (id: string, name: string, r: number) => ({
    id,
    name,
    size: 2,
    origin: { r, c: 0 },
    orientation: 'h' as const,
  })
  const crawler = hull('s', 'Sandcrawler', 0)
  const thopter = hull('o', 'Ornithopter', 2)
  const power = (sunk: { side: 'player' | 'ai'; ship: typeof crawler }[]): GameEvent => ({
    type: 'power',
    by: 'player',
    power: 'thumper',
    target: { coord: { r: 1, c: 1 } },
    area: [{ r: 1, c: 1 }],
    shots: [{ coord: { r: 1, c: 1 }, result: sunk.length ? 'sunk' : 'hit' }],
    sunk,
    landed: true,
  })

  it('a sinking shot carries the ship it sinks, on the board it was fired at', () => {
    const fired: GameEvent = {
      type: 'shot',
      by: 'player',
      coord: { r: 0, c: 1 },
      result: 'sunk',
      ship: crawler,
    }
    const item = enqueueEvents(createShotQueue(), [fired]).state.active!
    expect(item).toMatchObject({
      kind: 'shot',
      sunk: [{ side: 'ai', id: 's', name: 'Sandcrawler' }],
    })
    const plain = enqueueEvents(createShotQueue(), [shot('ai', 0, 1, 'hit')]).state.active!
    expect(plain).toMatchObject({ kind: 'shot', sunk: [] })
  })

  it('a special attack that sinks ships lands with the sink explosion, then the sand', () => {
    const { log } = playOut([
      power([
        { side: 'ai', ship: crawler },
        { side: 'player', ship: thopter },
      ]),
    ])
    const sounds = log.map((e) => e.sound)
    expect(sounds).not.toContain('thumperImpact')
    const blast = sounds.indexOf('sinkExplosion')
    expect(blast).toBeGreaterThan(-1)
    expect(sounds.slice(blast)).toEqual(['sinkExplosion', 'sink'])
    expect(log[blast + 1]!.at - log[blast]!.at).toBeGreaterThanOrEqual(SINK_DELAY_MS)
    const item = enqueueEvents(createShotQueue(), [
      power([
        { side: 'ai', ship: crawler },
        { side: 'player', ship: thopter },
      ]),
    ]).state.active!
    expect(item).toMatchObject({
      kind: 'power',
      sunk: [
        { side: 'ai', name: 'Sandcrawler' },
        { side: 'player', name: 'Ornithopter' },
      ],
    })
  })

  it('a special attack that sinks nothing keeps its own impact sound and no sink sounds', () => {
    const sounds = playOut([power([])]).log.map((e) => e.sound)
    expect(sounds).toContain('thumperImpact')
    expect(sounds).not.toContain('sinkExplosion')
    expect(sounds).not.toContain('sink')
  })

  it('a worm strike carries every ship it sinks', () => {
    const strike: GameEvent = {
      type: 'worm-strike',
      marks: [],
      by: 'player',
      target: 'ai',
      line: [{ r: 0, c: 0 }],
      hits: [],
      sunk: [
        { side: 'ai', ship: crawler },
        { side: 'ai', ship: thopter },
      ],
    }
    const item = enqueueEvents(createShotQueue(), [strike]).state.active!
    expect(item).toMatchObject({
      kind: 'worm-strike',
      sunk: [
        { side: 'ai', name: 'Sandcrawler' },
        { side: 'ai', name: 'Ornithopter' },
      ],
    })
  })
})

describe('special-ready notice', () => {
  const safeCell = (board: ReturnType<typeof newGame>['ai'], skip = 0) => {
    const occupied = new Set(
      board.ships.flatMap((s) =>
        Array.from({ length: s.size }, (_, i) =>
          s.orientation === 'h'
            ? `${s.origin.r},${s.origin.c + i}`
            : `${s.origin.r + i},${s.origin.c}`,
        ),
      ),
    )
    const rocks = new Set(board.rocks.map((r) => `${r.r},${r.c}`))
    let seen = 0
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        if (board.struck[r]![c] || occupied.has(`${r},${c}`) || rocks.has(`${r},${c}`)) continue
        if (seen++ === skip) return { r, c }
      }
    }
    throw new Error('no safe empty cell left')
  }

  it('triggers only on player moves 7, 14, and 21 (with full at cap), never on other moves or AI moves', () => {
    const ships = randomFleet(createRng(11), FLEET, [])
    let state = newGame(ships, 7, { rocks: [], playerFaction: 'fremen' })
    const seen: { move: number; charges: number; full: boolean; power: string }[] = []

    for (let move = 1; move <= 22; move++) {
      const pBefore = state
      const pRes = playerFire(state, safeCell(state.ai))
      if (!pRes.ok) throw new Error(pRes.reason)
      const notice = specialReadyForMove(pBefore, pRes.state, pRes.events)
      if (notice) seen.push({ move, ...notice })
      state = pRes.state

      const aiBefore = state
      const aiRes = aiFire(state, safeCell(state.player))
      if (!aiRes.ok) throw new Error(aiRes.reason)
      // Never fires for AI moves, even on AI moves 7, 14, and 21.
      expect(specialReadyForMove(aiBefore, aiRes.state, aiRes.events)).toBeNull()
      state = aiRes.state
    }

    expect(seen).toEqual([
      { move: 7, power: 'thumper', charges: 1, full: false },
      { move: 14, power: 'thumper', charges: 2, full: false },
      { move: 21, power: 'thumper', charges: 2, full: true },
    ])
  })

  it('does not trigger when the player fires a special on a 7th move', () => {
    const ships = randomFleet(createRng(11), FLEET, [])
    let state = newGame(ships, 7, { rocks: [], playerFaction: 'harkonnen' })
    for (let move = 1; move <= 13; move++) {
      const p = playerFire(state, safeCell(state.ai))
      if (!p.ok) throw new Error(p.reason)
      const a = aiFire(p.state, safeCell(p.state.player))
      if (!a.ok) throw new Error(a.reason)
      state = a.state
    }
    // Move 14 is a special attack: spends a charge and earns none, so no notice.
    const res = playerPower(state, { coord: { r: 0, c: 0 }, orientation: 'h' })
    if (!res.ok) throw new Error(res.reason)
    expect(specialReadyForMove(state, res.state, res.events)).toBeNull()
  })

  it('queues behind a worm-warning banner on move 14 and plays powerUnlocked when it starts', () => {
    const warning: GameEvent = {
      type: 'worm-warning',
      by: 'player',
      target: 'ai',
      line: [
        { r: 0, c: 0 },
        { r: 0, c: 1 },
        { r: 0, c: 2 },
      ],
    }
    const events: GameEvent[] = [shot('player', 1, 1, 'miss'), warning]
    const notice = { power: 'thumper' as const, charges: 2, full: false }

    let step = enqueueEvents(createShotQueue(), events, notice)
    expect(step.state.active?.kind).toBe('shot')
    expect(step.state.pending.map((i) => i.kind)).toEqual(['worm-warning', 'special-ready'])
    // unplayedEvents ignores the UI-only special-ready item so the log slice stays aligned.
    expect(unplayedEvents(events, step.state)).toHaveLength(2)

    // Flight -> impact -> worm-warning
    step = advanceQueue(step.state)
    step = advanceQueue(step.state)
    expect(step.state.active?.kind).toBe('worm-warning')
    expect(step.sound).toBe('wormWarning')
    expect(unplayedEvents(events, step.state)).toHaveLength(1)

    // worm-warning -> special-ready (plays powerUnlocked)
    step = advanceQueue(step.state)
    expect(step.state.active).toMatchObject({
      kind: 'special-ready',
      power: 'thumper',
      charges: 2,
      full: false,
    })
    expect(step.sound).toBe('powerUnlocked')
    expect(durationForItem(step.state.active!, false)).toBe(SPECIAL_READY_MS)
    expect(durationForItem(step.state.active!, true)).toBe(REDUCED_SPECIAL_READY_MS)
    expect(turnLabel(step.state, { canFire: false, over: false })).toBe('Special weapon ready!')
    expect(unplayedEvents(events, step.state)).toHaveLength(0)

    // special-ready -> idle
    step = advanceQueue(step.state)
    expect(step.state.active).toBeNull()
    expect(isQueueBusy(step.state)).toBe(false)
  })

  it('uses "Charges full." as the turn label for the full variant', () => {
    const step = enqueueEvents(createShotQueue(), [], { power: 'lasgun', charges: 2, full: true })
    expect(step.sound).toBe('powerUnlocked')
    expect(turnLabel(step.state, { canFire: false, over: false })).toBe('Charges full.')
  })
})
