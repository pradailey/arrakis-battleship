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
  REDUCED_END_HOLD_MS,
  revealedSunkShips,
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

const queueOf = (events: GameEvent[]): ShotQueueState =>
  enqueueEvents(createShotQueue(), events).state

const ids = (ships: readonly PlacedShip[]) => ships.map((s) => s.id)

const must = (res: ReturnType<typeof playerFire>): GameState => {
  if (!res.ok) throw new Error(res.reason)
  return res.state
}

describe('sunk reveal timing', () => {
  const orni = ship('ornithopter', 2, 0, 0)
  const carry = ship('carryall', 4, 5, 2, 'v')
  const sunkBoard = boardWith([orni, carry], [...cellsOf(orni), { r: 5, c: 2 }])
  const sinkingShot: GameEvent = {
    type: 'shot',
    by: 'player',
    coord: { r: 0, c: 1 },
    result: 'sunk',
  }

  it('waits for the sinking shot to fly and land before revealing the ship', () => {
    let q = queueOf([sinkingShot])
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'flight' })
    expect(revealedSunkShips(sunkBoard, 'ai', q)).toEqual([])

    q = advanceQueue(q).state
    expect(q.active).toMatchObject({ kind: 'shot', phase: 'impact' })
    expect(revealedSunkShips(sunkBoard, 'ai', q)).toEqual([])

    q = advanceQueue(q).state
    expect(isQueueBusy(q)).toBe(false)
    expect(ids(revealedSunkShips(sunkBoard, 'ai', q))).toEqual(['ornithopter'])
  })

  it('reveals only sunk ships: a ship with a hit but cells still afloat stays hidden', () => {
    expect(ids(revealedSunkShips(sunkBoard, 'ai', createShotQueue()))).toEqual(['ornithopter'])
  })

  it('a shot still queued for the same cell on the other board does not hold the reveal', () => {
    const q = queueOf([{ type: 'shot', by: 'ai', coord: { r: 0, c: 1 }, result: 'miss' }])
    expect(isShipSettled(q, 'ai', orni)).toBe(true)
    expect(isShipSettled(q, 'player', orni)).toBe(false)
  })

  it('a pending shot on another ship does not hold back a ship that has already settled', () => {
    const q = queueOf([{ type: 'shot', by: 'player', coord: { r: 6, c: 2 }, result: 'hit' }])
    expect(ids(revealedSunkShips(sunkBoard, 'ai', q))).toEqual(['ornithopter'])
  })

  it('a worm kill reveals the ship after the worm strike plays, on both boards', () => {
    const line = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
    ]
    const wormed = boardWith([orni], line)
    let q = queueOf([
      { type: 'shot', by: 'ai', coord: { r: 9, c: 9 }, result: 'miss' },
      { type: 'worm-strike', line, hits: [], sunk: [] },
    ])
    // The AI's shot at an unrelated cell is still flying, with the worm queued behind it.
    expect(revealedSunkShips(wormed, 'player', q)).toEqual([])
    expect(revealedSunkShips(wormed, 'ai', q)).toEqual([])
    q = advanceQueue(advanceQueue(q).state).state
    expect(q.active?.kind).toBe('worm-strike')
    expect(revealedSunkShips(wormed, 'player', q)).toEqual([])
    q = advanceQueue(q).state
    expect(ids(revealedSunkShips(wormed, 'player', q))).toEqual(['ornithopter'])
    expect(ids(revealedSunkShips(wormed, 'ai', q))).toEqual(['ornithopter'])
  })

  it('when the worm sinks the last ship, the wreck is revealed before the game-over beat ends', () => {
    let s = newGame([ship('o', 2, 0, 0)], 1, { rocks: [] })
    const line = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
    ]
    let last: GameEvent[] = []
    for (let i = 0; i < WORM_INTERVAL; i++) {
      s = must(playerFire(s, { r: 9, c: i }))
      if (i === WORM_INTERVAL - 1) s = { ...s, pendingWorm: line }
      const res = aiFire(s, { r: 9, c: i })
      if (!res.ok) throw new Error(res.reason)
      s = res.state
      last = res.events
    }
    expect(s.phase).toBe('over')
    expect(last.map((e) => e.type)).toEqual(['shot', 'worm-strike', 'game-over'])

    let q = queueOf(last)
    while (q.active && q.active.kind !== 'game-over') {
      expect(revealedSunkShips(s.player, 'player', q)).toEqual([])
      q = advanceQueue(q).state
    }
    expect(ids(revealedSunkShips(s.player, 'player', q))).toEqual(['o'])
    q = advanceQueue(q).state
    expect(isQueueBusy(q)).toBe(false)
    expect(ids(revealedSunkShips(s.player, 'player', q))).toEqual(['o'])
  })

  it('holds the end screen long enough for the final reveal, and shorter under reduced motion', () => {
    expect(endHoldMs(false)).toBe(END_HOLD_MS)
    expect(endHoldMs(true)).toBe(REDUCED_END_HOLD_MS)
    expect(REDUCED_END_HOLD_MS).toBeLessThan(END_HOLD_MS)
  })
})
