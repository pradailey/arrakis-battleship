import { describe, expect, it } from 'vitest'
import { cellsOf, emptyBoard, randomFleet } from './board'
import type { GameState } from './game'
import { aiFire, newGame, playerFire } from './game'
import { createRng } from './rng'
import type { Coord, PlacedShip } from './types'
import { applyWorm, pickWormLine, WORM_INTERVAL } from './worm'

const ship = (id: string, size: number, r: number, c: number, o: 'h' | 'v' = 'h'): PlacedShip => ({
  id,
  name: id,
  size,
  origin: { r, c },
  orientation: o,
})

const must = (res: ReturnType<typeof playerFire>): GameState => {
  if (!res.ok) throw new Error(`unexpected invalid move: ${res.reason}`)
  return res.state
}

/** Plays rounds with both sides firing into cells that are known to be empty. */
function playQuietRounds(state: GameState, rounds: number): GameState {
  let s = state
  for (let i = 0; i < rounds && s.phase !== 'over'; i++) {
    const r = Math.floor(s.round / 10)
    const c = s.round % 10
    s = must(playerFire(s, findEmpty(s, 'ai', { r, c })))
    if (s.phase === 'over') break
    s = must(aiFire(s, findEmpty(s, 'player', { r, c })))
  }
  return s
}

function findEmpty(s: GameState, side: 'player' | 'ai', start: Coord): Coord {
  const board = side === 'ai' ? s.ai : s.player
  const occupied = new Set(board.ships.flatMap(cellsOf).map((c) => `${c.r},${c.c}`))
  for (let i = 0; i < 100; i++) {
    const idx = (start.r * 10 + start.c + i) % 100
    const coord = { r: Math.floor(idx / 10), c: idx % 10 }
    if (!occupied.has(`${coord.r},${coord.c}`) && !board.struck[coord.r]?.[coord.c]) return coord
  }
  throw new Error('no empty cell')
}

describe('turn flow', () => {
  const fleet = randomFleet(createRng(1))

  it('starts on the player turn and alternates', () => {
    let s = newGame(fleet, 42)
    expect(s.phase).toBe('player-turn')
    s = must(playerFire(s, { r: 0, c: 0 }))
    expect(s.phase).toBe('ai-turn')
    s = must(aiFire(s, { r: 0, c: 0 }))
    expect(s.phase).toBe('player-turn')
    expect(s.round).toBe(2)
  })

  it('rejects moves out of turn', () => {
    const s = newGame(fleet, 42)
    expect(aiFire(s, { r: 0, c: 0 })).toEqual({ ok: false, reason: 'not-your-turn' })
    const after = must(playerFire(s, { r: 0, c: 0 }))
    expect(playerFire(after, { r: 1, c: 1 })).toEqual({ ok: false, reason: 'not-your-turn' })
  })

  it('declares the player the winner when the AI fleet is gone', () => {
    let s = newGame(fleet, 7)
    const targets = s.ai.ships.flatMap(cellsOf)
    let aiIdx = 0
    for (const t of targets) {
      if (s.ai.struck[t.r]?.[t.c]) continue // the worm may already have taken it
      s = must(playerFire(s, t))
      if (s.phase === 'over') break
      s = must(aiFire(s, findEmpty(s, 'player', { r: 0, c: aiIdx++ % 10 })))
    }
    expect(s.phase).toBe('over')
    expect(s.winner).toBe('player')
    expect(playerFire(s, { r: 9, c: 9 })).toEqual({ ok: false, reason: 'game-over' })
  })
})

describe('sandworm', () => {
  it('picks the same line for the same seed and always stays on the board', () => {
    expect(pickWormLine(createRng(5))).toEqual(pickWormLine(createRng(5)))
    for (let seed = 0; seed < 500; seed++) {
      const line = pickWormLine(createRng(seed))
      expect(line).toHaveLength(3)
      for (const { r, c } of line) {
        expect(r).toBeGreaterThanOrEqual(0)
        expect(r).toBeLessThan(10)
        expect(c).toBeGreaterThanOrEqual(0)
        expect(c).toBeLessThan(10)
      }
      const [a, , b] = line
      expect(a && b && (a.r === b.r || a.c === b.c)).toBe(true)
    }
  })

  it('damages ships on both sides', () => {
    const line = [
      { r: 3, c: 3 },
      { r: 3, c: 4 },
      { r: 3, c: 5 },
    ]
    const mine = { ...emptyBoard(), ships: [ship('m', 4, 0, 4, 'v')] }
    const theirs = { ...emptyBoard(), ships: [ship('t', 2, 3, 5)] }
    const a = applyWorm(mine, line)
    const b = applyWorm(theirs, line)
    expect(a.hits.map((h) => h.coord)).toEqual([{ r: 3, c: 4 }])
    expect(b.hits.map((h) => h.coord)).toEqual([{ r: 3, c: 5 }])
    expect(a.board.struck[3]?.[4]).toBe(true)
    expect(b.board.struck[3]?.[5]).toBe(true)
    expect(a.board.struck[3]?.[3]).toBe(false)
  })

  it('does not double-count already-hit cells or re-sink sunk ships', () => {
    const line = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
    ]
    const board = {
      ...emptyBoard(),
      ships: [ship('o', 2, 0, 0)],
    }
    const once = applyWorm(board, line)
    expect(once.sunk.map((s) => s.id)).toEqual(['o'])
    const twice = applyWorm(once.board, line)
    expect(twice.hits).toEqual([])
    expect(twice.sunk).toEqual([])
  })

  it('warns one round ahead and strikes both fleets every 5 rounds', () => {
    let s = newGame(randomFleet(createRng(3)), 99)
    s = playQuietRounds(s, WORM_INTERVAL - 1)
    expect(s.round).toBe(WORM_INTERVAL)
    expect(s.pendingWorm).toHaveLength(3)
    expect(s.events.some((e) => e.type === 'worm-warning')).toBe(true)
    const line = s.pendingWorm ?? []
    s = playQuietRounds(s, 1)
    expect(s.pendingWorm).toBeNull()
    const strike = s.events.find((e) => e.type === 'worm-strike')
    expect(strike && strike.type === 'worm-strike' && strike.line).toEqual(line)
    for (const coord of line) {
      for (const board of [s.player, s.ai]) {
        const occupied = board.ships
          .flatMap(cellsOf)
          .some((c) => c.r === coord.r && c.c === coord.c)
        if (occupied) expect(board.struck[coord.r]?.[coord.c]).toBe(true)
      }
    }
  })

  it('ends the game when the worm sinks the last ship', () => {
    let s = newGame([ship('o', 2, 0, 0)], 1)
    s = playQuietRounds(s, WORM_INTERVAL - 1)
    const line = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
    ]
    s = { ...s, pendingWorm: line }
    s = playQuietRounds(s, 1)
    expect(s.phase).toBe('over')
    expect(s.winner).toBe('ai')
    expect(s.events.at(-1)).toEqual({ type: 'game-over', winner: 'ai' })
  })
})
