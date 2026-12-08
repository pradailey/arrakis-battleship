import { describe, expect, it } from 'vitest'
import type { GameEvent } from './game'
import {
  advanceQueue,
  createShotQueue,
  durationForItem,
  enqueueEvents,
  FLIGHT_MS,
  impactForResult,
  isCoordInFlight,
  isInputLocked,
  isQueueBusy,
  IMPACT_MS,
  REDUCED_FLIGHT_MS,
  REDUCED_SINKING_MS,
  SINK_DELAY_MS,
  SINKING_MS,
  SINKING_SOUND,
  shotSoundFor,
} from './shotQueue'
import type { QueueSound, QueueStep, ShotQueueState } from './shotQueue'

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
    // A sinking shot explodes first; the sinking sound follows in its own phase.
    expect(shotSoundFor('sunk')).toBe('hit')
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
      'worm:surface',
      'worm:submerge',
      'game-over',
    ])
    expect(sounds).toEqual(['launch', 'hit', 'sink', 'wormApproach', 'wormAttack', null, 'lose'])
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

  it('a sinking hit plays the explosion first, then the sinking sound once the explosion ends', () => {
    const { log, endedAt } = playOut([shot('player', 0, 0, 'sunk')])
    expect(log).toEqual([
      { at: 0, sound: 'launch' },
      { at: FLIGHT_MS, sound: 'hit' },
      { at: FLIGHT_MS + SINK_DELAY_MS, sound: 'sink' },
    ])
    expect(endedAt).toBe(FLIGHT_MS + SINK_DELAY_MS + SINKING_MS)
  })

  it('keeps the explosion-to-sinking gap under reduced motion, and shortens only the visuals', () => {
    const { log, endedAt } = playOut([shot('ai', 4, 4, 'sunk')], true)
    expect(log.map((e) => e.sound)).toEqual(['launch', 'hit', 'sink'])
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
      ...['launch', 'hit', 'sink'],
      ...['launch', 'hit'],
      ...['launch', 'hit'],
      ...['launch', 'hit', 'sink'],
      ...['launch', 'hit', 'sink'],
    ])
    const at = (sound: QueueSound) => log.filter((e) => e.sound === sound).map((e) => e.at)
    const gaps = (times: number[]) => times.slice(1).map((t, i) => t - times[i]!)
    // Explosions are at least a flight and an impact apart; sinking sounds a whole turn apart.
    expect(Math.min(...gaps(at('hit')))).toBeGreaterThanOrEqual(FLIGHT_MS + IMPACT_MS)
    expect(Math.min(...gaps(at('sink')))).toBeGreaterThan(FLIGHT_MS + SINK_DELAY_MS)
    // Every sinking sound comes a full explosion after the hit before it.
    for (const t of at('sink')) {
      const hitBefore = Math.max(...at('hit').filter((h) => h < t))
      expect(t - hitBefore).toBe(SINK_DELAY_MS)
    }
  })
})
