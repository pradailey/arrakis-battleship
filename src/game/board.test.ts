import { describe, expect, it } from 'vitest'
import {
  allSunk,
  emptyBoard,
  fire,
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
