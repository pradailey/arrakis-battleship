import { describe, expect, it } from 'vitest'
import { cellsOf, emptyBoard, isSunk, randomFleet, viewOf } from './board'
import type { GameEvent, GameState, Move } from './game'
import { restoreMatchFactions } from './faction'
import { FLEET } from './fleet'
import { aiFire, newGame, playerFire, playMove } from './game'
import { shotTally } from './match'
import { describeEvent } from './messages'
import { rocksForSeed } from './rocks'
import { createRng } from './rng'
import type { Coord, PlacedShip, Side } from './types'
import { applyWorm, movesUntilStrike, pickWormLine, WORM_INTERVAL, wormRecordErrors } from './worm'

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

const withSign = (s: GameState, target: Side, line: Coord[]): GameState => ({
  ...s,
  wormSign: { ...s.wormSign, [target]: line },
})

const wormEvents = (events: readonly GameEvent[]) =>
  events.filter((e) => e.type === 'worm-warning' || e.type === 'worm-strike')

const row0: Coord[] = [
  { r: 0, c: 0 },
  { r: 0, c: 1 },
  { r: 0, c: 2 },
]

/**
 * A stand-in for an F11 special attack: one move that fires at every listed cell, resolved after
 * the worm strike it earns. It records which cells were already struck when it resolved.
 */
function barrage(cells: readonly Coord[], seen: boolean[] = []): Move {
  return {
    order: 'after-worm',
    check: () => null,
    resolve: (state, by, events) => {
      let s = state
      for (const coord of cells) {
        const board = by === 'player' ? s.ai : s.player
        seen.push(board.struck[coord.r]?.[coord.c] === true)
        if (board.struck[coord.r]?.[coord.c]) continue
        const struck = board.struck.map((row, r) =>
          row.map((v, c) => v || (r === coord.r && c === coord.c)),
        )
        const next = { ...board, struck }
        s = by === 'player' ? { ...s, ai: next } : { ...s, player: next }
        events.push({ type: 'shot', by, coord, result: 'miss' })
      }
      return s
    },
  }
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
    expect(pickWormLine(createRng(5), emptyBoard())).toEqual(
      pickWormLine(createRng(5), emptyBoard()),
    )
    for (let seed = 0; seed < 500; seed++) {
      const line = pickWormLine(createRng(seed), emptyBoard()) ?? []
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

  it('damages every ship segment in the line and marks the rest of it as misses', () => {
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
    // The empty sand in the line is marked as a miss, on either board, and nothing else changes.
    expect(a.marks).toEqual([
      { r: 3, c: 3 },
      { r: 3, c: 5 },
    ])
    expect(b.marks).toEqual([
      { r: 3, c: 3 },
      { r: 3, c: 4 },
    ])
    expect(viewOf(a.board)[3]?.slice(3, 6)).toEqual(['miss', 'hit', 'miss'])
    for (const res of [a, b]) expect(res.board.struck.flat().filter(Boolean)).toHaveLength(3)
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

  it('counts moves per team: each team gets its own worm on its 5th, 10th, 15th move', () => {
    let s = newGame(fleetFor(99, 3), 99)
    s = { ...s, moves: { player: 2, ai: 0 } }
    const strikes: { by: Side; target: Side; move: number }[] = []
    for (let i = 0; i < 3 * WORM_INTERVAL && s.phase !== 'over'; i++) {
      const before = s.events.length
      s = playQuietRounds(s, 1)
      for (const e of s.events.slice(before)) {
        if (e.type === 'worm-strike') {
          strikes.push({ by: e.by, target: e.target, move: s.moves[e.by] })
        }
      }
    }
    expect(s.moves).toEqual({ player: 2 + 3 * WORM_INTERVAL, ai: 3 * WORM_INTERVAL })
    expect(strikes).toEqual([
      { by: 'player', target: 'ai', move: 5 },
      { by: 'ai', target: 'player', move: 5 },
      { by: 'player', target: 'ai', move: 10 },
      { by: 'ai', target: 'player', move: 10 },
      { by: 'player', target: 'ai', move: 15 },
      { by: 'ai', target: 'player', move: 15 },
    ])
  })

  it('calls worm sign one move before the strike, on the opposing board only', () => {
    let s = newGame(fleetFor(99, 3), 99)
    s = playQuietRounds(s, WORM_INTERVAL - 2)
    expect(s.wormSign).toEqual({ player: null, ai: null })
    expect(movesUntilStrike(s.moves.player)).toBe(2)

    // The player's 4th move calls the sign on the enemy board; the AI's has not come yet.
    let res = playerFire(s, findEmpty(s, 'ai', { r: 8, c: 0 }))
    if (!res.ok) throw new Error(res.reason)
    const sign = wormEvents(res.events)
    expect(sign).toHaveLength(1)
    expect(sign[0]).toMatchObject({ type: 'worm-warning', by: 'player', target: 'ai' })
    s = res.state
    expect(s.wormSign.ai).toHaveLength(3)
    expect(s.wormSign.player).toBeNull()

    res = aiFire(s, findEmpty(s, 'player', { r: 8, c: 0 }))
    if (!res.ok) throw new Error(res.reason)
    expect(wormEvents(res.events)).toEqual([
      expect.objectContaining({ type: 'worm-warning', by: 'ai', target: 'player' }),
    ])
    s = res.state

    // The player's 5th move lands its strike on the enemy board and leaves the AI's sign alone.
    const line = s.wormSign.ai ?? []
    const playerBoard = s.player
    res = playerFire(s, findEmpty(s, 'ai', { r: 9, c: 0 }))
    if (!res.ok) throw new Error(res.reason)
    expect(res.events.map((e) => e.type)).toEqual(['shot', 'worm-strike'])
    expect(res.events[1]).toMatchObject({ by: 'player', target: 'ai', line })
    s = res.state
    expect(s.wormSign.ai).toBeNull()
    expect(s.wormSign.player).toHaveLength(3)
    expect(s.player).toEqual(playerBoard)
    for (const coord of line) {
      const occupied = s.ai.ships.flatMap(cellsOf).some((c) => c.r === coord.r && c.c === coord.c)
      if (occupied) expect(s.ai.struck[coord.r]?.[coord.c]).toBe(true)
    }
    const strike = res.events[1]!
    if (strike.type !== 'worm-strike') throw new Error('expected a strike')
    expect(strike.hits.every((h) => h.side === 'ai')).toBe(true)
  })

  it('a strike only hits the board the earning team attacks, even with ships in the line on both', () => {
    const fleet = [ship('o', 3, 0, 0)]
    let s = newGame(fleet, 7, { rocks: [] })
    s = { ...s, ai: { ...s.ai, ships: [ship('x', 3, 0, 0), ...s.ai.ships.slice(1)] } }
    s = playQuietRounds(s, WORM_INTERVAL - 1)
    s = withSign(withSign(s, 'ai', row0), 'player', row0)
    const res = playerFire(s, findEmpty(s, 'ai', { r: 9, c: 9 }))
    if (!res.ok) throw new Error(res.reason)
    expect(res.state.ai.struck[0]?.slice(0, 3)).toEqual([true, true, true])
    expect(res.state.player.struck[0]?.slice(0, 3)).toEqual([false, false, false])
    expect(describeEvent(res.events[1]!)).toBe(
      'The worm sweeps row 1 on the enemy dunes: 3 hits, 0 empty. Enemy x is Lost to the desert.',
    )
  })

  it('logs the sign and sweep by row for horizontal lines and column for vertical lines (BUG-F21-2)', () => {
    const colLine = [
      { r: 2, c: 4 },
      { r: 3, c: 4 },
      { r: 4, c: 4 },
    ]
    const rowLine = [
      { r: 2, c: 3 },
      { r: 2, c: 4 },
      { r: 2, c: 5 },
    ]
    expect(describeEvent({ type: 'worm-warning', by: 'ai', target: 'player', line: colLine })).toBe(
      "Worm sign near column E on your dunes: it strikes after the enemy's next move.",
    )
    expect(describeEvent({ type: 'worm-warning', by: 'player', target: 'ai', line: rowLine })).toBe(
      'Worm sign near row 3 on the enemy dunes: it strikes after your next move.',
    )
    const o = ship('o', 2, 3, 3)
    expect(
      describeEvent({
        type: 'worm-strike',
        marks: [],
        by: 'ai',
        target: 'player',
        line: colLine,
        hits: [
          { side: 'player', coord: { r: 3, c: 4 }, ship: o },
          { side: 'player', coord: { r: 4, c: 4 }, ship: o },
        ],
        sunk: [],
      }),
    ).toBe('The worm sweeps column E on your dunes: 2 hits, 0 empty.')
  })

  it('counts special attacks as moves', () => {
    let s = newGame(fleetFor(99, 3), 99)
    s = playQuietRounds(s, WORM_INTERVAL - 2)
    // A special attack is the player's 4th move: it counts, and calls worm sign.
    const res = playMove(s, 'player', barrage([findEmpty(s, 'ai', { r: 9, c: 0 })]))
    if (!res.ok) throw new Error(res.reason)
    expect(res.state.moves.player).toBe(WORM_INTERVAL - 1)
    expect(res.state.phase).toBe('ai-turn')
    expect(wormEvents(res.events)).toEqual([
      expect.objectContaining({ type: 'worm-warning', by: 'player', target: 'ai' }),
    ])
  })

  it('when a strike coincides with a special attack, the worm lands first and the attack resolves after it', () => {
    let s = newGame(fleetFor(99, 3), 99)
    s = playQuietRounds(s, WORM_INTERVAL - 1)
    const line = s.wormSign.ai ?? []
    const seen: boolean[] = []
    const res = playMove(s, 'player', barrage([line[0]!, { r: 9, c: 9 }], seen))
    if (!res.ok) throw new Error(res.reason)
    expect(res.events[0]?.type).toBe('worm-strike')
    expect(res.events.slice(1).every((e) => e.type === 'shot')).toBe(true)
    expect(res.events[0]).toMatchObject({ type: 'worm-strike', by: 'player', target: 'ai' })
    // The attack saw the board as the worm left it: the worm hit or marked every line cell.
    expect(seen[0]).toBe(true)
    expect(res.state.moves.player).toBe(WORM_INTERVAL)

    // A shot, by contrast, lands before the strike it earns.
    let t = playQuietRounds(newGame(fleetFor(99, 3), 99), WORM_INTERVAL - 1)
    const shotRes = playerFire(t, line[0]!)
    if (!shotRes.ok) throw new Error(shotRes.reason)
    expect(shotRes.events.map((e) => e.type)).toEqual(['shot', 'worm-strike'])
    t = shotRes.state
    expect(t.moves.player).toBe(WORM_INTERVAL)
  })

  it('if the worm sinks the last ship before a special attack resolves, the match ends and the attack does not land', () => {
    let s = newGame(fleetFor(3, 2), 3, { rocks: [] })
    s = { ...s, ai: { ...s.ai, ships: [ship('last', 2, 0, 0)] } }
    s = playQuietRounds(s, WORM_INTERVAL - 1)
    s = withSign(s, 'ai', row0)
    const res = playMove(s, 'player', barrage([{ r: 9, c: 9 }]))
    if (!res.ok) throw new Error(res.reason)
    expect(res.events.map((e) => e.type)).toEqual(['worm-strike', 'game-over'])
    expect(res.state.winner).toBe('player')
    expect(res.state.ai.struck[9]?.[9]).toBe(false)
  })

  it('ends the game when the worm sinks the last ship, after the shot that earned it', () => {
    let s = newGame([ship('o', 2, 0, 0)], 1, { rocks: [] })
    s = playQuietRounds(s, WORM_INTERVAL - 1)
    const p = must(playerFire(s, findEmpty(s, 'ai', { r: 9, c: 0 })))
    const res = aiFire(withSign(p, 'player', row0), findEmpty(p, 'player', { r: 9, c: 0 }))
    if (!res.ok) throw new Error(res.reason)
    expect(res.events.map((e) => e.type)).toEqual(['shot', 'worm-strike', 'game-over'])
    expect(res.state.phase).toBe('over')
    expect(res.state.winner).toBe('ai')
    expect(res.state.events.at(-1)).toEqual({ type: 'game-over', winner: 'ai' })
    expect(aiFire(res.state, { r: 5, c: 5 })).toEqual({ ok: false, reason: 'game-over' })
  })

  it("the player's worm can win the match by sinking the enemy's last ship", () => {
    let s = newGame([ship('o', 2, 5, 5)], 1, { rocks: [] })
    s = { ...s, ai: { ...s.ai, ships: [ship('last', 3, 0, 0)] } }
    s = playQuietRounds(s, WORM_INTERVAL - 1)
    s = withSign(s, 'ai', row0)
    const res = playerFire(s, { r: 9, c: 9 })
    if (!res.ok) throw new Error(res.reason)
    expect(res.events.map((e) => e.type)).toEqual(['shot', 'worm-strike', 'game-over'])
    expect(res.state.winner).toBe('player')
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
      'Your Maula dart strikes E4. Shot struck a boulder: shot wasted.',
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
    const line = [rocks[0]!, { r: 3, c: 5 }, { r: 3, c: 6 }]
    s = withSign(withSign(s, 'ai', line), 'player', line)
    s = playQuietRounds(s, 1)
    const strikes = s.match.events.filter((e) => e.type === 'worm-strike')
    expect(strikes.map((e) => e.type === 'worm-strike' && e.target)).toEqual(['ai', 'player'])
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

    expect(wormRecordErrors(s.match)).toEqual([])

    // Replaying the record from scratch reproduces the same match, worm strikes included.
    let replay = newGame(s.match.fleets.player, s.match.seed, { rocks: s.match.rocks })
    for (const e of shots) {
      if (e.type !== 'shot') continue
      replay = must(e.by === 'player' ? playerFire(replay, e.coord) : aiFire(replay, e.coord))
    }
    expect(replay.match).toEqual(s.match)
    expect(replay.player).toEqual(s.player)
    expect(replay.ai).toEqual(s.ai)
    expect(replay.wormSign).toEqual(s.wormSign)
  })

  it('replays reproduce every worm sign and strike line from the seed, across many matches', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = newGame(fleetFor(seed), seed)
      s = playQuietRounds(s, 3 * WORM_INTERVAL)
      const worms = s.match.events.filter((e) => e.type !== 'shot')
      expect(worms.length).toBeGreaterThanOrEqual(4)
      let replay = newGame(s.match.fleets.player, seed, { rocks: s.match.rocks })
      for (const e of s.match.events) {
        if (e.type !== 'shot') continue
        replay = must(e.by === 'player' ? playerFire(replay, e.coord) : aiFire(replay, e.coord))
      }
      expect(replay.match.events).toEqual(s.match.events)
      expect(wormRecordErrors(replay.match)).toEqual([])
    }
  })

  it('flags a record whose worm strike landed on the wrong board', () => {
    let s = newGame(fleetFor(5), 5)
    s = playQuietRounds(s, WORM_INTERVAL)
    const events = s.match.events.map((e) =>
      e.type === 'worm-strike' && e.by === 'player' ? { ...e, target: 'player' as const } : e,
    )
    const bad = events.findIndex((e) => e.type === 'worm-strike' && e.by === 'player')
    const errors = wormRecordErrors({ ...s.match, events })
    expect(errors).not.toEqual([])
    expect(errors[0]).toBe(`unexpected worm strike by player on player (event ${bad})`)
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
