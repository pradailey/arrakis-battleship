import { describe, expect, it } from 'vitest'
import type { Board, BoardView, CellView } from '../game'
import { createRng, emptyBoard, fire, randomFleet, viewOf } from '../game'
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
