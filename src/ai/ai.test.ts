import { describe, expect, it } from 'vitest'
import type { Board, BoardView, CellView } from '../game'
import {
  aiFire,
  applyWorm,
  createRng,
  emptyBoard,
  fire,
  FLEET,
  newGame,
  playerFire,
  randomFleet,
  rocksForSeed,
  viewOf,
} from '../game'
import { chooseShot, targetCandidates } from './ai'
import { shipHeatmap } from './powers'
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

describe('AI and worm-marked sand', () => {
  const sweep = [
    { r: 4, c: 3 },
    { r: 4, c: 4 },
    { r: 4, c: 5 },
  ]

  it('treats worm marks as known-empty: never shot, never hunted, no heat', () => {
    const ship = { id: 's', name: 's', size: 3, origin: { r: 3, c: 4 }, orientation: 'v' as const }
    const worm = applyWorm({ ...emptyBoard(), ships: [ship] }, sweep)
    expect(worm.marks).toEqual([sweep[0], sweep[2]])
    const view = viewOf(worm.board)
    for (const m of worm.marks) expect(view[m.r]?.[m.c]).toBe('miss')
    const marked = new Set(worm.marks.map(({ r, c }) => `${r},${c}`))
    // The hard AI hunts round the worm's hit but skips the marked cells beside it.
    const hunt = targetCandidates(view).map(({ r, c }) => `${r},${c}`)
    expect(hunt.length).toBeGreaterThan(0)
    for (const k of hunt) expect(marked.has(k)).toBe(false)
    const heat = shipHeatmap(view, [3])
    for (const m of worm.marks) expect(heat[m.r]?.[m.c]).toBe(0)
    for (const difficulty of ['easy', 'hard'] as const) {
      for (let seed = 0; seed < 200; seed++) {
        const shot = chooseShot(view, difficulty, createRng(seed))
        expect(marked.has(`${shot.r},${shot.c}`)).toBe(false)
      }
    }
  })

  it('never fires at a worm-marked cell in 100 seeded matches', () => {
    let marks = 0
    for (let seed = 0; seed < 100; seed++) {
      let s = newGame(randomFleet(createRng(seed + 1), FLEET, rocksForSeed(seed)), seed)
      const rngs = { player: createRng(seed * 3), ai: createRng(seed * 5) }
      const marked = { player: new Set<string>(), ai: new Set<string>() }
      while (s.phase !== 'over') {
        const by = s.phase === 'player-turn' ? 'player' : 'ai'
        const target = by === 'player' ? 'ai' : 'player'
        const coord = chooseShot(viewOf(s[target]), 'hard', rngs[by])
        expect(marked[target].has(`${coord.r},${coord.c}`)).toBe(false)
        const res = by === 'player' ? playerFire(s, coord) : aiFire(s, coord)
        if (!res.ok) throw new Error(res.reason)
        for (const e of res.events) {
          if (e.type !== 'worm-strike') continue
          for (const m of e.marks) marked[e.target].add(`${m.r},${m.c}`)
          marks += e.marks.length
        }
        s = res.state
      }
    }
    expect(marks).toBeGreaterThan(100)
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
      expect(res.rocks).toBe(8)
      expect(res.rockShots).toBe(0)
      expect(res.illegalMoves).toBe(0)
    }
  }, 30_000)
})
