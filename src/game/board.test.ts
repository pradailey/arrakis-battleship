import { describe, expect, it } from 'vitest'
import {
  allSunk,
  emptyBoard,
  findFleetPlacement,
  fire,
  isMissResult,
  placeShip,
  randomFleet,
  validatePlacement,
  viewOf,
} from './board'
import { FLEET } from './fleet'
import { createRng } from './rng'
import type { Board, PlacedShip } from './types'

const ship = (
  id: string,
  size: number,
  r: number,
  c: number,
  orientation: 'h' | 'v' = 'h',
): PlacedShip => ({ id, name: id, size, origin: { r, c }, orientation })

const boardWith = (...ships: PlacedShip[]): Board => ({ ...emptyBoard(), ships })

describe('placement validation', () => {
  it('accepts ships flush against every edge', () => {
    expect(validatePlacement([], ship('a', 5, 0, 5))).toBeNull()
    expect(validatePlacement([], ship('a', 5, 9, 0))).toBeNull()
    expect(validatePlacement([], ship('a', 5, 5, 9, 'v'))).toBeNull()
    expect(validatePlacement([], ship('a', 5, 0, 0, 'v'))).toBeNull()
  })

  it('rejects ships that run off the board', () => {
    expect(validatePlacement([], ship('a', 5, 0, 6))).toBe('out-of-bounds')
    expect(validatePlacement([], ship('a', 5, 6, 0, 'v'))).toBe('out-of-bounds')
    expect(validatePlacement([], ship('a', 2, -1, 0))).toBe('out-of-bounds')
    expect(validatePlacement([], ship('a', 2, 0, 10))).toBe('out-of-bounds')
  })

  it('rejects overlapping ships but allows touching ones', () => {
    const existing = [ship('a', 3, 2, 2)]
    expect(validatePlacement(existing, ship('b', 3, 0, 3, 'v'))).toBe('overlap')
    expect(validatePlacement(existing, ship('b', 3, 3, 2))).toBeNull()
  })

  it('ignores the ship being moved when re-validating it (rotation)', () => {
    const existing = [ship('a', 3, 2, 2)]
    expect(validatePlacement(existing, ship('a', 3, 2, 2, 'v'))).toBeNull()
  })

  it('placeShip replaces a ship with the same id', () => {
    const first = placeShip(emptyBoard(), ship('a', 3, 0, 0))
    if (!first.ok) throw new Error('expected ok')
    const moved = placeShip(first.board, ship('a', 3, 5, 5))
    expect(moved.ok && moved.board.ships).toEqual([ship('a', 3, 5, 5)])
  })

  it('randomFleet always produces a full valid fleet', () => {
    for (let seed = 0; seed < 200; seed++) {
      const fleet = randomFleet(createRng(seed))
      expect(fleet.map((s) => s.id)).toEqual(FLEET.map((s) => s.id))
      fleet.forEach((s, i) => expect(validatePlacement(fleet.slice(0, i), s)).toBeNull())
    }
  })
})

describe('hit and sunk detection', () => {
  it('reports miss, hit, then sunk', () => {
    let board = boardWith(ship('o', 2, 4, 4))
    const miss = fire(board, { r: 0, c: 0 })
    expect(miss.ok && miss.result).toBe('miss')
    const hit = fire(board, { r: 4, c: 4 })
    if (!hit.ok) throw new Error('expected ok')
    expect(hit.result).toBe('hit')
    board = hit.board
    const sunk = fire(board, { r: 4, c: 5 })
    expect(sunk.ok && sunk.result).toBe('sunk')
    expect(sunk.ok && sunk.ship?.id).toBe('o')
  })

  it('rejects duplicate and out-of-bounds shots', () => {
    const board = boardWith(ship('o', 2, 4, 4))
    const first = fire(board, { r: 1, c: 1 })
    if (!first.ok) throw new Error('expected ok')
    expect(fire(first.board, { r: 1, c: 1 })).toEqual({ ok: false, reason: 'repeat' })
    expect(fire(board, { r: 10, c: 0 })).toEqual({ ok: false, reason: 'out-of-bounds' })
    expect(fire(board, { r: 0.5, c: 0 })).toEqual({ ok: false, reason: 'out-of-bounds' })
  })

  it('does not mutate the original board', () => {
    const board = boardWith(ship('o', 2, 4, 4))
    fire(board, { r: 4, c: 4 })
    expect(board.struck[4]?.[4]).toBe(false)
  })

  it('viewOf hides ships and marks sunk cells', () => {
    let board = boardWith(ship('o', 2, 0, 0), ship('c', 3, 5, 5))
    for (const coord of [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 5, c: 5 },
      { r: 9, c: 9 },
    ]) {
      const res = fire(board, coord)
      if (!res.ok) throw new Error('expected ok')
      board = res.board
    }
    const view = viewOf(board)
    expect(view[0]?.[0]).toBe('sunk')
    expect(view[5]?.[5]).toBe('hit')
    expect(view[5]?.[6]).toBe('unknown')
    expect(view[9]?.[9]).toBe('miss')
  })
})

describe('win condition', () => {
  it('allSunk is true only when every ship is sunk', () => {
    let board = boardWith(ship('o', 2, 0, 0), ship('p', 2, 2, 0))
    expect(allSunk(board)).toBe(false)
    for (const coord of [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 2, c: 0 },
    ]) {
      const res = fire(board, coord)
      if (!res.ok) throw new Error('expected ok')
      board = res.board
    }
    expect(allSunk(board)).toBe(false)
    const last = fire(board, { r: 2, c: 1 })
    expect(last.ok && allSunk(last.board)).toBe(true)
  })

  it('an empty board is not a loss', () => {
    expect(allSunk(emptyBoard())).toBe(false)
  })
})

describe('rocks on the board', () => {
  const rocks = [
    { r: 2, c: 3 },
    { r: 7, c: 7 },
  ]

  it('rejects a ship placed on a rock, including when rotated onto one', () => {
    expect(validatePlacement([], ship('a', 3, 2, 1), rocks)).toBe('rock')
    expect(validatePlacement([], ship('a', 3, 0, 3, 'v'), rocks)).toBe('rock')
    expect(validatePlacement([], ship('a', 3, 2, 4), rocks)).toBeNull()
    // Clicking a boulder with a long ship near the edge reports the boulder, not the edge.
    expect(validatePlacement([], ship('a', 5, 7, 7), rocks)).toBe('rock')
    expect(validatePlacement([], ship('a', 5, 7, 6), [])).toBe('out-of-bounds')
    expect(validatePlacement([ship('a', 3, 1, 3)], ship('a', 3, 1, 3, 'v'), rocks)).toBe('rock')
    const res = placeShip(emptyBoard(rocks), ship('a', 2, 7, 6))
    expect(res).toEqual({ ok: false, reason: 'rock' })
  })

  it('a shot at a rock resolves as "rock", is wasted, and cannot be repeated', () => {
    const board: Board = { ...emptyBoard(rocks), ships: [ship('o', 2, 4, 4)] }
    const res = fire(board, { r: 2, c: 3 })
    if (!res.ok) throw new Error('expected ok')
    expect(res.result).toBe('rock')
    expect(res.ship).toBeUndefined()
    expect(allSunk(res.board)).toBe(false)
    expect(fire(res.board, { r: 2, c: 3 })).toEqual({ ok: false, reason: 'repeat' })
    expect(isMissResult('rock')).toBe(true)
    expect(isMissResult('miss')).toBe(true)
    expect(isMissResult('hit')).toBe(false)
  })

  it('viewOf shows rocks to the opponent before and after they are fired on', () => {
    const board = emptyBoard(rocks)
    expect(viewOf(board)[2]?.[3]).toBe('rock')
    const res = fire(board, { r: 7, c: 7 })
    expect(res.ok && viewOf(res.board)[7]?.[7]).toBe('rock')
  })

  it('randomFleet never puts a ship on a rock', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ r: i, c: (i * 3) % 10 }))
    for (let seed = 0; seed < 200; seed++) {
      const fleet = randomFleet(createRng(seed), FLEET, many)
      expect(fleet.map((s) => s.id)).toEqual(FLEET.map((s) => s.id))
      fleet.forEach((s, i) => expect(validatePlacement(fleet.slice(0, i), s, many)).toBeNull())
    }
  })

  it('findFleetPlacement finds a layout when one exists and reports when none does', () => {
    const fleet = findFleetPlacement(rocks)
    expect(fleet).not.toBeNull()
    fleet!.forEach((s, i) => expect(validatePlacement(fleet!.slice(0, i), s, rocks)).toBeNull())
    const rowFleet = Array.from({ length: 10 }, (_, i) => ({ id: `r${i}`, name: 'Row', size: 10 }))
    expect(findFleetPlacement([], rowFleet)).toHaveLength(10)
    expect(findFleetPlacement([{ r: 5, c: 5 }], rowFleet)).toBeNull()
  })

  it('randomFleet falls back to a searched layout when random tries cannot fit the fleet', () => {
    const nineRows = Array.from({ length: 9 }, (_, i) => ({ id: `r${i}`, name: 'Row', size: 10 }))
    const blocked = [{ r: 4, c: 0 }]
    const fleet = randomFleet(createRng(3), nineRows, blocked)
    expect(fleet).toHaveLength(9)
    fleet.forEach((s, i) => expect(validatePlacement(fleet.slice(0, i), s, blocked)).toBeNull())
    expect(() =>
      randomFleet(createRng(3), [...nineRows, { id: 'r9', name: 'Row', size: 10 }], blocked),
    ).toThrow()
  })
})
