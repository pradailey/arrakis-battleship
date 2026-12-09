import { describe, expect, it } from 'vitest'
import { cellsOf, emptyBoard, strike } from './board'
import type { GameEvent, GameState } from './game'
import { aiFire, newGame, playerFire } from './game'
import type { ShotQueueState } from './shotQueue'
import { advanceQueue, createShotQueue, enqueueEvents, isQueueBusy } from './shotQueue'
import {
  END_HOLD_MS,
  endHoldMs,
  isShipSettled,
  loggedEvents,
  REDUCED_END_HOLD_MS,
  revealedSunkShips,
  unplayedEvents,
} from './sunkReveal'
import type { Board, Coord, PlacedShip } from './types'
import { WORM_INTERVAL } from './worm'

const ship = (id: string, size: number, r: number, c: number, o: 'h' | 'v' = 'h'): PlacedShip => ({
  id,
  name: id,
  size,
  origin: { r, c },
  orientation: o,
})

const boardWith = (ships: PlacedShip[], struck: Coord[]): Board =>
  strike({ ...emptyBoard(), ships }, struck)

const queueOf = (events: readonly GameEvent[]): ShotQueueState =>
  enqueueEvents(createShotQueue(), events).state

const ids = (ships: readonly PlacedShip[]) => ships.map((s) => s.id)

const must = (res: ReturnType<typeof playerFire>): GameState => {
  if (!res.ok) throw new Error(res.reason)
  return res.state
}

const line: Coord[] = [
  { r: 0, c: 0 },
  { r: 0, c: 1 },
  { r: 0, c: 2 },
]

describe('unplayedEvents', () => {
  it('is the tail of the log that the queue has not finished animating', () => {
    const a: GameEvent = { type: 'shot', by: 'player', coord: { r: 1, c: 1 }, result: 'miss' }
    const b: GameEvent = { type: 'shot', by: 'ai', coord: { r: 2, c: 2 }, result: 'miss' }
    let q = queueOf([a, b])
    expect(unplayedEvents([a, b], q)).toEqual([a, b])
    q = advanceQueue(advanceQueue(q).state).state
    expect(unplayedEvents([a, b], q)).toEqual([b])
    q = advanceQueue(advanceQueue(q).state).state
    expect(unplayedEvents([a, b], q)).toEqual([])
  })
})

describe('loggedEvents', () => {
  const sinking: GameEvent = {
    type: 'shot',
    by: 'player',
    coord: { r: 0, c: 1 },
    result: 'sunk',
    ship: ship('ornithopter', 2, 0, 0),
  }
  const miss: GameEvent = { type: 'shot', by: 'ai', coord: { r: 2, c: 2 }, result: 'miss' }

  it('keeps a sinking shot out of the log until its wreck is revealed with the sinking sound', () => {
    const events = [sinking]
    let q = queueOf(events)
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'flight' })
    expect(loggedEvents(events, q)).toEqual([])
    q = advanceQueue(q).state
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'impact' })
    expect(loggedEvents(events, q)).toEqual([])
    q = advanceQueue(q).state
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'sinking' })
    expect(loggedEvents(events, q)).toEqual([sinking])
  })

  it('logs events in order, holding back everything after the first one still playing', () => {
    const events = [miss, sinking]
    let q = queueOf(events)
    expect(loggedEvents(events, q)).toEqual([])
    q = advanceQueue(advanceQueue(q).state).state
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'flight', by: 'player' })
    expect(loggedEvents(events, q)).toEqual([miss])
    expect(loggedEvents(events, createShotQueue())).toEqual(events)
  })
})

describe('sunk reveal timing', () => {
  const orni = ship('ornithopter', 2, 0, 0)
  const carry = ship('carryall', 4, 5, 2, 'v')
  const sunkBoard = boardWith([orni, carry], [...cellsOf(orni), { r: 5, c: 2 }])
  const sinking: GameEvent = { type: 'shot', by: 'player', coord: { r: 0, c: 1 }, result: 'sunk' }

  it('waits for the sinking shot to fly and explode, then reveals the ship with the sinking sound', () => {
    const events = [sinking]
    let q = queueOf(events)
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'flight' })
    expect(revealedSunkShips(sunkBoard, 'ai', unplayedEvents(events, q))).toEqual([])

    let step = advanceQueue(q)
    q = step.state
    expect(step.sound).toBe('sinkExplosion')
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'impact' })
    expect(revealedSunkShips(sunkBoard, 'ai', unplayedEvents(events, q))).toEqual([])

    step = advanceQueue(q)
    q = step.state
    expect(step.sound).toBe('sink')
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'sinking' })
    expect(ids(revealedSunkShips(sunkBoard, 'ai', unplayedEvents(events, q)))).toEqual([
      'ornithopter',
    ])

    q = advanceQueue(q).state
    expect(isQueueBusy(q)).toBe(false)
    expect(ids(revealedSunkShips(sunkBoard, 'ai', unplayedEvents(events, q)))).toEqual([
      'ornithopter',
    ])
  })

  it('reveals only sunk ships: a ship with a hit but cells still afloat stays hidden', () => {
    expect(ids(revealedSunkShips(sunkBoard, 'ai', []))).toEqual(['ornithopter'])
  })

  it('a shot still flying at the same cell on the other board does not hold the reveal', () => {
    const shot: GameEvent = { type: 'shot', by: 'ai', coord: { r: 0, c: 1 }, result: 'miss' }
    expect(isShipSettled([shot], 'ai', orni)).toBe(true)
    expect(isShipSettled([shot], 'player', orni)).toBe(false)
  })

  it('a pending shot on another ship does not hold back a ship that has already settled', () => {
    const shot: GameEvent = { type: 'shot', by: 'player', coord: { r: 6, c: 2 }, result: 'hit' }
    expect(ids(revealedSunkShips(sunkBoard, 'ai', [shot]))).toEqual(['ornithopter'])
  })

  it('a worm kill reveals the ship once the worm has submerged and its sink explosion ends', () => {
    const wormed = boardWith([orni], line)
    const events: GameEvent[] = [
      { type: 'shot', by: 'player', coord: { r: 9, c: 9 }, result: 'miss' },
      {
        type: 'worm-strike',
        marks: [],
        by: 'player',
        target: 'ai',
        line,
        hits: [
          { side: 'ai', coord: { r: 0, c: 0 }, ship: orni },
          { side: 'ai', coord: { r: 0, c: 1 }, ship: orni },
        ],
        sunk: [{ side: 'ai', ship: orni }],
      },
    ]
    let q = queueOf(events)
    const shown = () => ids(revealedSunkShips(wormed, 'ai', unplayedEvents(events, q)))
    expect(shown()).toEqual([])
    q = advanceQueue(advanceQueue(q).state).state
    expect(q.active).toMatchObject({ kind: 'worm-strike', phase: 'approach' })
    expect(shown()).toEqual([])
    q = advanceQueue(q).state
    expect(q.active).toMatchObject({ kind: 'worm-strike', phase: 'surface' })
    expect(shown()).toEqual([])
    // The worm sweeps its three cells, one step each; the wreck stays hidden throughout.
    q = advanceQueue(advanceQueue(q).state).state
    expect(q.active).toMatchObject({ kind: 'worm-strike', phase: 'surface', swept: 2 })
    expect(shown()).toEqual([])
    const submerge = advanceQueue(q)
    q = submerge.state
    expect(q.active).toMatchObject({ kind: 'worm-strike', phase: 'submerge' })
    expect(submerge.sound).toBe('sinkExplosion')
    expect(shown()).toEqual([])
    const sinkingStep = advanceQueue(q)
    q = sinkingStep.state
    expect(q.active).toMatchObject({ kind: 'worm-strike', phase: 'sinking' })
    expect(sinkingStep.sound).toBe('sink')
    expect(shown()).toEqual(['ornithopter'])
  })

  it('a later worm passing over an old wreck does not hide it again', () => {
    const wreck = boardWith([orni], cellsOf(orni))
    const harmless: GameEvent = {
      type: 'worm-strike',
      marks: [],
      by: 'ai',
      target: 'player',
      line,
      hits: [],
      sunk: [],
    }
    expect(ids(revealedSunkShips(wreck, 'player', [harmless]))).toEqual(['ornithopter'])
  })

  it('when the worm sinks the last ship, the wreck is revealed before the game-over beat ends', () => {
    let s = newGame([ship('o', 2, 0, 0)], 1, { rocks: [] })
    let last: GameEvent[] = []
    for (let i = 0; i < WORM_INTERVAL; i++) {
      s = must(playerFire(s, { r: 9, c: i }))
      // The AI's 5th move strikes the player's board: aim its called line at the last ship.
      if (i === WORM_INTERVAL - 1) s = { ...s, wormSign: { ...s.wormSign, player: line } }
      const res = aiFire(s, { r: 9, c: i })
      if (!res.ok) throw new Error(res.reason)
      s = res.state
      last = res.events
    }
    expect(s.phase).toBe('over')
    expect(last.map((e) => e.type)).toEqual(['shot', 'worm-strike', 'game-over'])

    let q = queueOf(last)
    const shown = () => ids(revealedSunkShips(s.player, 'player', unplayedEvents(s.events, q)))
    while (q.active && !(q.active.kind === 'worm-strike' && q.active.phase === 'sinking')) {
      expect(shown()).toEqual([])
      q = advanceQueue(q).state
    }
    expect(shown()).toEqual(['o'])
    q = advanceQueue(q).state
    expect(q.active?.kind).toBe('game-over')
    expect(shown()).toEqual(['o'])
    q = advanceQueue(q).state
    expect(isQueueBusy(q)).toBe(false)
    expect(shown()).toEqual(['o'])
  })

  it('a sinking shot that ends the match reveals the wreck with the sinking sound, before game over', () => {
    const events: GameEvent[] = [sinking, { type: 'game-over', winner: 'player' }]
    let q = queueOf(events)
    q = advanceQueue(advanceQueue(q).state).state
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'sinking' })
    expect(unplayedEvents(events, q)).toEqual([events[1]])
    expect(ids(revealedSunkShips(sunkBoard, 'ai', unplayedEvents(events, q)))).toEqual([
      'ornithopter',
    ])
  })

  it('a shot queued after the sinking shot stays unplayed while the wreck sinks', () => {
    const other: GameEvent = { type: 'shot', by: 'player', coord: { r: 5, c: 2 }, result: 'hit' }
    const events: GameEvent[] = [sinking, other]
    let q = queueOf(events)
    q = advanceQueue(advanceQueue(q).state).state
    expect(q.active).toMatchObject({ phase: 'sinking' })
    expect(unplayedEvents(events, q)).toEqual([other])
  })

  it('holds the end screen long enough for the final reveal, and shorter under reduced motion', () => {
    expect(endHoldMs(false)).toBe(END_HOLD_MS)
    expect(endHoldMs(true)).toBe(REDUCED_END_HOLD_MS)
    expect(REDUCED_END_HOLD_MS).toBeLessThan(END_HOLD_MS)
  })
})
