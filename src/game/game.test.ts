import { describe, expect, it } from 'vitest'
import { cellsOf, emptyBoard, isSunk, randomFleet } from './board'
import type { GameState } from './game'
import { restoreMatchFactions } from './faction'
import { FLEET } from './fleet'
import { aiFire, newGame, playerFire } from './game'
import { shotTally } from './match'
import { describeEvent } from './messages'
import { rocksForSeed } from './rocks'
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
    const rock = board.rocks.some((k) => k.r === coord.r && k.c === coord.c)
    if (!rock && !occupied.has(`${coord.r},${coord.c}`) && !board.struck[coord.r]?.[coord.c]) {
      return coord
    }
  }
  throw new Error('no empty cell')
}

/** A random player fleet that fits around the rocks of the given match seed. */
const fleetFor = (seed: number, fleetSeed = 1) =>
  randomFleet(createRng(fleetSeed), FLEET, rocksForSeed(seed))

describe('turn flow', () => {
  const fleet = fleetFor(42)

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
    let s = newGame(fleetFor(7), 7)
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
    let s = newGame(fleetFor(99, 3), 99)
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
    let s = newGame([ship('o', 2, 0, 0)], 1, { rocks: [] })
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

describe('rocks in a match', () => {
  const rocks = [
    { r: 3, c: 4 },
    { r: 6, c: 6 },
    { r: 0, c: 9 },
    { r: 9, c: 0 },
  ]

  it('a player shot at a rock is wasted, logged as "rock", and cannot be repeated', () => {
    let s = newGame(randomFleet(createRng(5), FLEET, rocks), 5, { rocks })
    const res = playerFire(s, { r: 3, c: 4 })
    if (!res.ok) throw new Error(res.reason)
    expect(res.events[0]).toMatchObject({ type: 'shot', by: 'player', result: 'rock' })
    expect(describeEvent(res.events[0]!)).toBe(
      'You fire at E4. Shot struck a boulder: shot wasted.',
    )
    s = res.state
    expect(s.phase).toBe('ai-turn')
    expect(s.ai.ships.every((ship) => !isSunk(s.ai, ship))).toBe(true)
    s = must(aiFire(s, findEmpty(s, 'player', { r: 0, c: 0 })))
    expect(playerFire(s, { r: 3, c: 4 })).toEqual({ ok: false, reason: 'repeat' })
    expect(shotTally(s.match, 'player')).toEqual({ shots: 1, hits: 0, misses: 1, rocks: 1 })
  })

  it('the worm passes over rocks: rocks take no damage and ships beyond them still do', () => {
    const line = [
      { r: 3, c: 3 },
      { r: 3, c: 4 },
      { r: 3, c: 5 },
    ]
    const board = { ...emptyBoard(rocks), ships: [ship('a', 2, 3, 5), ship('b', 3, 1, 3, 'v')] }
    const res = applyWorm(board, line)
    expect(res.hits.map((h) => h.coord)).toEqual([
      { r: 3, c: 3 },
      { r: 3, c: 5 },
    ])
    expect(res.board.struck[3]?.[4]).toBe(false)
    expect(res.board.rocks).toEqual(rocks)
  })

  it('in a full match the worm strike leaves rock cells untouched on both boards', () => {
    let s = newGame(randomFleet(createRng(11), FLEET, rocks), 11, { rocks })
    s = playQuietRounds(s, WORM_INTERVAL - 1)
    s = { ...s, pendingWorm: [rocks[0]!, { r: 3, c: 5 }, { r: 3, c: 6 }] }
    s = playQuietRounds(s, 1)
    const strike = s.match.events.find((e) => e.type === 'worm-strike')
    expect(strike).toBeDefined()
    for (const board of [s.player, s.ai]) expect(board.struck[3]?.[4]).toBe(false)
  })

  it('records replay data: seed, rocks, fleets and every shot/worm event in order', () => {
    const seed = 2024
    let s = newGame(fleetFor(seed), seed)
    expect(s.match).toMatchObject({ version: 1, seed, rocks: rocksForSeed(seed), events: [] })
    expect(s.match.fleets.ai).toEqual(s.ai.ships)
    s = playQuietRounds(s, WORM_INTERVAL + 1)
    const kinds = s.match.events.map((e) => e.type)
    expect(kinds.filter((k) => k === 'shot')).toHaveLength((WORM_INTERVAL + 1) * 2)
    expect(kinds.indexOf('worm-warning')).toBeLessThan(kinds.indexOf('worm-strike'))
    const shots = s.match.events.filter((e) => e.type === 'shot')
    expect(shots[0]).toMatchObject({ round: 1, by: 'player' })
    expect(shots[1]).toMatchObject({ round: 1, by: 'ai' })
    expect(shots.at(-1)).toMatchObject({ round: WORM_INTERVAL + 1, by: 'ai' })

    // Replaying the record from scratch reproduces the same match.
    let replay = newGame(s.match.fleets.player, s.match.seed, { rocks: s.match.rocks })
    for (const e of shots) {
      if (e.type !== 'shot') continue
      replay = must(e.by === 'player' ? playerFire(replay, e.coord) : aiFire(replay, e.coord))
    }
    expect(replay.match).toEqual(s.match)
    expect(replay.player).toEqual(s.player)
    expect(replay.ai).toEqual(s.ai)
  })
})

describe('factions in the match record', () => {
  it('stores both factions and restores them from the replay', () => {
    const seed = 99
    const ships = randomFleet(createRng(1), FLEET, rocksForSeed(seed))
    const harkonnen = newGame(ships, seed, { playerFaction: 'harkonnen' })
    expect(harkonnen.match.factions).toEqual({ player: 'harkonnen', ai: 'fremen' })
    const restored = JSON.parse(JSON.stringify(harkonnen.match)) as typeof harkonnen.match
    expect(restoreMatchFactions(restored)).toEqual({ player: 'harkonnen', ai: 'fremen' })
    expect(newGame(ships, seed).match.factions).toEqual({ player: 'fremen', ai: 'harkonnen' })
  })
})
