import { describe, expect, it } from 'vitest'
import type { Board, BoardView, CellView } from '../game'
import { createRng, emptyBoard, fire, FLEET, randomFleet, viewOf } from '../game'
import { chooseShot, targetCandidates } from './ai'
import { simulateGame } from './simulate'

const blankView = (): CellView[][] =>
  Array.from({ length: 10 }, () => Array<CellView>(10).fill('unknown'))

describe('AI move legality', () => {
  for (const difficulty of ['easy', 'hard'] as const) {
    it(`${difficulty}: fills the whole board without repeats or out-of-bounds shots`, () => {
      const rng = createRng(11)
      let board: Board = { ...emptyBoard(), ships: randomFleet(rng) }
      const seen = new Set<string>()
      for (let i = 0; i < 100; i++) {
        const shot = chooseShot(viewOf(board), difficulty, rng)
        const key = `${shot.r},${shot.c}`
        expect(seen.has(key)).toBe(false)
        seen.add(key)
        const res = fire(board, shot)
        if (!res.ok) throw new Error(`illegal shot ${key}: ${res.reason}`)
        board = res.board
      }
      expect(seen.size).toBe(100)
      expect(() => chooseShot(viewOf(board), difficulty, rng)).toThrow()
    })
  }

  it('hard AI probes neighbours of an unsunk hit', () => {
    const view = blankView()
    view[4]![4] = 'hit'
    const options = targetCandidates(view as BoardView)
    expect(options).toHaveLength(4)
    const shot = chooseShot(view as BoardView, 'hard', createRng(1))
    expect(Math.abs(shot.r - 4) + Math.abs(shot.c - 4)).toBe(1)
  })

  it('hard AI extends a line of hits instead of probing sideways', () => {
    const view = blankView()
    view[4]![4] = 'hit'
    view[4]![5] = 'hit'
    expect(targetCandidates(view as BoardView)).toEqual(
      expect.arrayContaining([
        { r: 4, c: 3 },
        { r: 4, c: 6 },
      ]),
    )
    expect(targetCandidates(view as BoardView)).toHaveLength(2)
  })

  it('hard AI ignores sunk ships and stays inside the board at the edges', () => {
    const view = blankView()
    view[0]![0] = 'sunk'
    view[0]![1] = 'sunk'
    view[9]![9] = 'hit'
    const options = targetCandidates(view as BoardView)
    expect(options).toEqual(
      expect.arrayContaining([
        { r: 8, c: 9 },
        { r: 9, c: 8 },
      ]),
    )
    expect(options).toHaveLength(2)
  })
})

describe('AI vs AI simulation', () => {
  it('finishes 100 games with no illegal moves or hangs', () => {
    for (let seed = 0; seed < 100; seed++) {
      const res = simulateGame(seed, seed % 2 ? 'hard' : 'easy', seed % 3 ? 'easy' : 'hard')
      expect(res.illegalMoves).toBe(0)
      expect(res.hung).toBe(false)
      expect(res.winner).not.toBeNull()
    }
  })
})

describe('AI and rocks', () => {
  const rocks = [
    { r: 0, c: 0 },
    { r: 4, c: 5 },
    { r: 5, c: 4 },
    { r: 9, c: 9 },
    { r: 2, c: 2 },
  ]
  const onRock = (shot: { r: number; c: number }) =>
    rocks.some((k) => k.r === shot.r && k.c === shot.c)

  for (const difficulty of ['easy', 'hard'] as const) {
    it(`${difficulty}: never fires at a rock, and stops when only rocks are left`, () => {
      const rng = createRng(21)
      let board: Board = {
        ...emptyBoard(rocks),
        ships: randomFleet(rng, FLEET, rocks),
      }
      for (let i = 0; i < 100 - rocks.length; i++) {
        const shot = chooseShot(viewOf(board), difficulty, rng)
        expect(onRock(shot)).toBe(false)
        const res = fire(board, shot)
        if (!res.ok) throw new Error(`illegal shot: ${res.reason}`)
        expect(res.result).not.toBe('rock')
        board = res.board
      }
      expect(() => chooseShot(viewOf(board), difficulty, rng)).toThrow()
    })
  }

  it('hard AI does not probe a rock next to a hit', () => {
    const view = blankView()
    view[4]![4] = 'hit'
    view[4]![5] = 'rock'
    view[5]![4] = 'rock'
    const options = targetCandidates(view as BoardView)
    expect(options).toHaveLength(2)
    expect(options).toEqual(
      expect.arrayContaining([
        { r: 3, c: 4 },
        { r: 4, c: 3 },
      ]),
    )
  })

  it('hard AI extends a line the other way when a rock caps one end', () => {
    const view = blankView()
    view[4]![3] = 'hit'
    view[4]![4] = 'hit'
    view[4]![5] = 'rock'
    expect(targetCandidates(view as BoardView)).toEqual([{ r: 4, c: 2 }])
  })

  it('no AI fires at a rock across 200 simulated games with rocks', () => {
    for (let seed = 0; seed < 200; seed++) {
      const res = simulateGame(seed, seed % 2 ? 'hard' : 'easy', seed % 3 ? 'easy' : 'hard')
      expect(res.rocks).toBeGreaterThanOrEqual(4)
      expect(res.rockShots).toBe(0)
      expect(res.illegalMoves).toBe(0)
    }
  })
})
