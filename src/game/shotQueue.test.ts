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
  REDUCED_FLIGHT_MS,
  shotSoundFor,
} from './shotQueue'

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
    expect(shotSoundFor('sunk')).toBe('sink')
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
      phases.push(a.kind === 'shot' ? `shot:${a.phase}:${a.impact}` : a.kind)
      step = advanceQueue(step.state)
    }

    expect(phases).toEqual(['shot:flight:ship', 'shot:impact:ship', 'worm-strike', 'game-over'])
    expect(sounds).toEqual(['launch', 'sink', 'wormAttack', 'lose'])
  })

  it('locks input during flight, impact, worm events, and AI turn, then unlocks on idle player turn', () => {
    const empty = createShotQueue()
    expect(isInputLocked(empty, 'player-turn')).toBe(false)
    expect(isInputLocked(empty, 'ai-turn')).toBe(true)
    expect(isInputLocked(empty, 'over')).toBe(true)

    const flying = enqueueEvents(empty, [
      shot('ai', 3, 3, 'miss'),
      { type: 'worm-warning', line: [{ r: 0, c: 0 }] },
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
