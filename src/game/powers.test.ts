import { describe, expect, it } from 'vitest'
import { isStruck, isSunk } from './board'
import type { GameEvent, GameState } from './game'
import { aiFire, aiPower, newGame, playerFire, playerPower, powerBlocked } from './game'
import type { FactionId } from './faction'
import { shotTally } from './match'
import { describeEvent } from './messages'
import type { PowerTarget } from './powers'
import {
  FACTION_POWER,
  FACTION_WEAPON,
  lasgunLine,
  movesUntilPower,
  NORMAL_WEAPONS,
  POWER_UNLOCK_MOVES,
  POWERS,
  powerUnlocked,
  thumperArea,
} from './powers'
import { replayMatch, replayMatches } from './replay'
import { matchStats } from './stats'
import type { Coord, PlacedShip, Side } from './types'
import { BOARD_SIZE } from './types'
import { WORM_INTERVAL, wormRecordErrors } from './worm'

const ship = (id: string, size: number, r: number, c: number, o: 'h' | 'v' = 'h'): PlacedShip => ({
  id,
  name: id,
  size,
  origin: { r, c },
  orientation: o,
})

const key = ({ r, c }: Coord) => `${r},${c}`
const keys = (cells: readonly Coord[]) => cells.map(key).sort()

type Setup = {
  player?: PlacedShip[]
  ai?: PlacedShip[]
  rocks?: Coord[]
  faction?: FactionId
  moves?: number
  aiMoves?: number
}

/** A match with hand-placed fleets on both boards, fast-forwarded to `moves` moves per team. */
function setup({
  player = [ship('p1', 2, 9, 0)],
  ai = [ship('a1', 2, 9, 0)],
  rocks = [],
  faction = 'fremen',
  moves = POWER_UNLOCK_MOVES,
  aiMoves = moves,
}: Setup = {}): GameState {
  const s = newGame(player, 7, { rocks, playerFaction: faction })
  return {
    ...s,
    ai: { ...s.ai, ships: ai },
    moves: { player: moves, ai: aiMoves },
    match: { ...s.match, fleets: { player, ai } },
  }
}

const must = (res: ReturnType<typeof playerPower>) => {
  if (!res.ok) throw new Error(`unexpected invalid move: ${res.reason}`)
  return res
}

const powerEvent = (events: readonly GameEvent[]) => {
  const e = events.find((x) => x.type === 'power')
  if (e?.type !== 'power') throw new Error('no power event')
  return e
}

describe('power geometry', () => {
  it("the Thumper's 3x3 is clipped at corners and edges", () => {
    expect(thumperArea({ r: 4, c: 4 })).toHaveLength(9)
    expect(keys(thumperArea({ r: 0, c: 0 }))).toEqual(
      keys([
        { r: 0, c: 0 },
        { r: 0, c: 1 },
        { r: 1, c: 0 },
        { r: 1, c: 1 },
      ]),
    )
    expect(thumperArea({ r: 9, c: 9 })).toHaveLength(4)
    expect(thumperArea({ r: 0, c: 9 })).toHaveLength(4)
    expect(thumperArea({ r: 0, c: 5 })).toHaveLength(6)
    expect(thumperArea({ r: 5, c: 9 })).toHaveLength(6)
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const area = thumperArea({ r, c })
        expect(area.some((cell) => cell.r === r && cell.c === c)).toBe(true)
        expect(area.every((cell) => Math.abs(cell.r - r) <= 1 && Math.abs(cell.c - c) <= 1)).toBe(
          true,
        )
      }
    }
  })

  it("the Lasgun's line always covers 9 cells containing the target, in both orientations", () => {
    for (const orientation of ['h', 'v'] as const) {
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const line = lasgunLine({ r, c }, orientation)
          expect(line).toHaveLength(9)
          expect(new Set(line.map(key)).size).toBe(9)
          expect(line.some((cell) => cell.r === r && cell.c === c)).toBe(true)
          if (orientation === 'h') expect(line.every((cell) => cell.r === r)).toBe(true)
          else expect(line.every((cell) => cell.c === c)).toBe(true)
          expect(line.every((x) => x.r >= 0 && x.c >= 0 && x.r < 10 && x.c < 10)).toBe(true)
        }
      }
    }
    expect(lasgunLine({ r: 3, c: 0 }, 'h').map((x) => x.c)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    expect(lasgunLine({ r: 3, c: 9 }, 'h').map((x) => x.c)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(lasgunLine({ r: 0, c: 2 }, 'v').map((x) => x.r)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  })
})

describe('unlocking and spending', () => {
  it('unlocks after exactly 10 moves: N counts down and the 11th move may use it', () => {
    expect(POWER_UNLOCK_MOVES).toBe(10)
    expect(Array.from({ length: 12 }, (_, m) => movesUntilPower(m))).toEqual([
      10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0,
    ])
    expect(powerUnlocked(9)).toBe(false)
    expect(powerUnlocked(10)).toBe(true)
    for (let moves = 0; moves < POWER_UNLOCK_MOVES; moves++) {
      const s = setup({ moves })
      const res = playerPower(s, { coord: { r: 4, c: 4 } })
      expect(res).toEqual({ ok: false, reason: 'power-locked' })
      expect(powerBlocked(s, 'player')).toBe('power-locked')
    }
    const res = must(playerPower(setup({ moves: 10 }), { coord: { r: 4, c: 4 } }))
    expect(res.state.moves.player).toBe(11)
    expect(res.state.phase).toBe('ai-turn')
  })

  it('a rejected power does not use the turn or count as a move', () => {
    const s = setup({ moves: 3 })
    expect(playerPower(s, { coord: { r: 4, c: 4 } }).ok).toBe(false)
    const shot = playerFire(s, { r: 0, c: 0 })
    expect(shot.ok && shot.state.moves.player).toBe(4)
  })

  it('can be used once per match: a second use is rejected as spent', () => {
    let s = must(playerPower(setup(), { coord: { r: 4, c: 4 } })).state
    expect(s.powers.player).toMatchObject({ power: 'thumper', move: 11 })
    s = { ...s, phase: 'player-turn' }
    expect(playerPower(s, { coord: { r: 0, c: 0 } })).toEqual({ ok: false, reason: 'power-spent' })
    expect(powerBlocked(s, 'player')).toBe('power-spent')
  })

  it('rejects malformed targets', () => {
    const s = setup({ faction: 'harkonnen' })
    expect(playerPower(s, { coord: { r: 10, c: 0 }, orientation: 'h' }).ok).toBe(false)
    expect(playerPower(s, { coord: { r: 0, c: 0 } }).ok).toBe(false)
    expect(playerPower(setup(), { coord: { r: -1, c: 0 } }).ok).toBe(false)
  })

  it('each side uses its own faction power', () => {
    expect(FACTION_POWER).toEqual({ fremen: 'thumper', harkonnen: 'lasgun' })
    const s = { ...setup({ faction: 'harkonnen' }), phase: 'ai-turn' as const }
    const res = aiPower(s, { coord: { r: 4, c: 4 } })
    expect(res.ok && powerEvent(res.events).power).toBe('thumper')
  })
})

describe('Thumper Strike', () => {
  it('hits ship segments in the 3x3 on both fleets, friendly fire included, and ignores rocks', () => {
    const s = setup({
      player: [ship('p1', 3, 4, 3)],
      ai: [ship('a1', 2, 3, 4, 'v'), ship('a2', 2, 9, 0)],
      rocks: [{ r: 5, c: 5 }],
    })
    const res = must(playerPower(s, { coord: { r: 4, c: 4 } }))
    const e = powerEvent(res.events)
    expect(keys(e.area)).toEqual(keys(thumperArea({ r: 4, c: 4 })))
    // 9 cells minus the rock: 8 new shots on the enemy board.
    expect(e.shots).toHaveLength(8)
    expect(e.shots.some((x) => x.coord.r === 5 && x.coord.c === 5)).toBe(false)
    expect(
      e.shots
        .filter((x) => x.result !== 'miss')
        .map((x) => key(x.coord))
        .sort(),
    ).toEqual(['3,4', '4,4'])
    expect(isSunk(res.state.ai, s.ai.ships[0]!)).toBe(true)
    // Own fleet: p1 covers (4,3),(4,4),(4,5): all inside the area.
    expect(keys(e.friendly.map((f) => f.coord))).toEqual(['4,3', '4,4', '4,5'])
    expect(e.sunk.map((x) => `${x.side}:${x.ship.id}`).sort()).toEqual(['ai:a1', 'player:p1'])
    // Rocks are untouched on both boards; empty sand on the user's own board is not marked.
    expect(isStruck(res.state.ai, { r: 5, c: 5 })).toBe(false)
    expect(isStruck(res.state.player, { r: 5, c: 5 })).toBe(false)
    expect(isStruck(res.state.player, { r: 3, c: 3 })).toBe(false)
    expect(res.state.powers.player).toMatchObject({ hits: 2, friendlyHits: 3 })
  })

  it('does not double-count already-fired cells, and accuracy counts only the new shots', () => {
    let s = setup({ ai: [ship('a1', 3, 0, 0), ship('a2', 2, 9, 0)] })
    // Fire at (0,0) (hit) and (1,1) (miss) first, outside the power flow.
    s = { ...s, phase: 'player-turn' }
    let res = playerFire(s, { r: 0, c: 0 })
    if (!res.ok) throw new Error()
    s = { ...res.state, phase: 'player-turn' }
    res = playerFire(s, { r: 1, c: 1 })
    if (!res.ok) throw new Error()
    s = { ...res.state, phase: 'player-turn' }
    const power = must(playerPower(s, { coord: { r: 0, c: 0 } }))
    const e = powerEvent(power.events)
    // Area: (0,0),(0,1),(1,0),(1,1). Two already fired; new: (0,1) hit, (1,0) miss.
    expect(keys(e.shots.map((x) => x.coord))).toEqual(['0,1', '1,0'])
    expect(e.shots.map((x) => x.result)).toEqual(['hit', 'miss'])
    expect(shotTally(power.state.match, 'player')).toEqual({
      shots: 4,
      hits: 2,
      misses: 2,
      rocks: 0,
    })
    expect(matchStats(power.state.match)).toMatchObject({ shots: 4, hits: 2, accuracy: 50 })
    expect(matchStats(power.state.match).power).toEqual({
      id: 'thumper',
      used: true,
      move: 13,
      hits: 1,
      friendlyHits: 0,
    })
  })
})

describe('Lasgun Strike', () => {
  it('sweeps a row, passes over rocks and hits only the enemy fleet', () => {
    const s = setup({
      faction: 'harkonnen',
      player: [ship('p1', 3, 4, 4)],
      ai: [ship('a1', 2, 4, 0), ship('a2', 3, 4, 6), ship('a3', 2, 8, 8)],
      rocks: [{ r: 4, c: 3 }],
    })
    const res = must(playerPower(s, { coord: { r: 4, c: 3 }, orientation: 'h' }))
    const e = powerEvent(res.events)
    expect(e.area).toHaveLength(9)
    expect(e.area.map((x) => x.c)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    // 9 cells minus the rock at (4,3).
    expect(e.shots).toHaveLength(8)
    expect(e.shots.filter((x) => x.result !== 'miss')).toHaveLength(5)
    expect(e.friendly).toEqual([])
    expect(res.state.player.struck.flat().some(Boolean)).toBe(false)
    expect(e.sunk.map((x) => x.ship.id).sort()).toEqual(['a1', 'a2'])
    expect(describeEvent(e)).toBe(
      'Lasgun beam sweeps row 5: 5 cells hit. Enemy a1 is Lost to the desert. Enemy a2 is Lost to the desert.',
    )
  })

  it('sweeps a column, shifted to stay on the board', () => {
    const s = setup({ faction: 'harkonnen', ai: [ship('a1', 3, 7, 2, 'v'), ship('a2', 2, 0, 0)] })
    const res = must(playerPower(s, { coord: { r: 9, c: 2 }, orientation: 'v' }))
    const e = powerEvent(res.events)
    expect(e.area.map((x) => x.r)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(e.area.every((x) => x.c === 2)).toBe(true)
    expect(e.shots.filter((x) => x.result === 'sunk')).toHaveLength(1)
    expect(describeEvent(e)).toMatch(/^Lasgun beam sweeps column C: 3 cells hit\./)
  })
})

describe('sunk and win detection', () => {
  it('a power that sinks the last enemy ship wins the match', () => {
    const s = setup({ faction: 'harkonnen', ai: [ship('a1', 2, 0, 0)] })
    const res = must(playerPower(s, { coord: { r: 0, c: 0 }, orientation: 'h' }))
    expect(res.state.phase).toBe('over')
    expect(res.state.winner).toBe('player')
    expect(res.events.map((x) => x.type)).toEqual(['power', 'game-over'])
  })

  it('a thumper that sinks both last fleets uses the simultaneous-loss rule', () => {
    const s = setup({ player: [ship('p1', 2, 0, 0)], ai: [ship('a1', 2, 1, 0)] })
    const res = must(playerPower(s, { coord: { r: 0, c: 0 } }))
    expect(res.state.winner).toBe('draw')
    expect(res.events.at(-1)).toEqual({ type: 'game-over', winner: 'draw' })
  })

  it('a thumper that sinks only its own last ship loses the match', () => {
    const s = setup({ player: [ship('p1', 2, 0, 0)], ai: [ship('a1', 2, 9, 0)] })
    const res = must(playerPower(s, { coord: { r: 0, c: 0 } }))
    expect(res.state.winner).toBe('ai')
  })
})

describe('worm strike on the same turn', () => {
  const line = [
    { r: 5, c: 0 },
    { r: 5, c: 1 },
    { r: 5, c: 2 },
  ]
  const due = (s: GameState): GameState => ({
    ...s,
    moves: { ...s.moves, player: 3 * WORM_INTERVAL - 1 },
    wormSign: { ...s.wormSign, ai: line },
  })

  it('resolves the worm first, then the power, which skips the cells the worm took', () => {
    const s = due(setup({ ai: [ship('a1', 3, 5, 0), ship('a2', 2, 9, 9)] }))
    const res = must(playerPower(s, { coord: { r: 5, c: 1 } }))
    expect(res.events.map((x) => x.type)).toEqual(['worm-strike', 'power'])
    const e = powerEvent(res.events)
    // The worm took all three a1 cells, so the thumper only fires on the six cells around them.
    expect(e.shots.map((x) => key(x.coord)).sort()).toEqual(
      ['4,0', '4,1', '4,2', '6,0', '6,1', '6,2'].sort(),
    )
    expect(e.shots.every((x) => x.result === 'miss')).toBe(true)
    expect(res.state.moves.player).toBe(15)
  })

  it('if the worm ends the match first, the power is logged as spent but lands nothing', () => {
    const s = due(setup({ ai: [ship('a1', 3, 5, 0)] }))
    const res = must(playerPower(s, { coord: { r: 0, c: 0 } }))
    expect(res.events.map((x) => x.type)).toEqual(['worm-strike', 'power', 'game-over'])
    const e = powerEvent(res.events)
    expect(e.landed).toBe(false)
    expect(e.shots).toEqual([])
    expect(res.state.winner).toBe('player')
    expect(isStruck(res.state.ai, { r: 0, c: 0 })).toBe(false)
    expect(res.state.powers.player).toMatchObject({ move: 15, hits: 0 })
    expect(describeEvent(e)).toBe('Thumper planted at A1, but the battle is already decided.')
  })
})

describe('weapon names and log text', () => {
  it('names each faction weapon', () => {
    expect(NORMAL_WEAPONS[FACTION_WEAPON.fremen].name).toBe('Maula Pistol')
    expect(NORMAL_WEAPONS[FACTION_WEAPON.harkonnen].name).toBe('Harkonnen Artillery')
    expect(POWERS[FACTION_POWER.fremen].name).toBe('Thumper Strike')
    expect(POWERS[FACTION_POWER.harkonnen].name).toBe('Lasgun Strike')
  })

  it('logs shots with the shooter weapon', () => {
    const fremen = setup({ moves: 0, ai: [ship('a1', 2, 6, 1)] })
    const shot = playerFire(fremen, { r: 6, c: 1 })
    if (!shot.ok) throw new Error()
    expect(describeEvent(shot.events[0]!)).toBe('Your Maula dart strikes B7: Spice spilled!')
    const harkonnen = setup({ moves: 0, faction: 'harkonnen' })
    const miss = playerFire(harkonnen, { r: 3, c: 3 })
    if (!miss.ok) throw new Error()
    expect(describeEvent(miss.events[0]!)).toBe('Your Artillery shell lands on D4: Shifting sands.')
    expect(describeEvent({ ...miss.events[0]!, by: 'ai', weapon: 'maula' } as GameEvent)).toBe(
      'Enemy Maula dart strikes D4: Shifting sands.',
    )
  })

  it('logs powers differently for each side', () => {
    const s = setup({ ai: [ship('a1', 2, 3, 3)], player: [ship('p1', 2, 9, 9)] })
    const mine = powerEvent(must(playerPower(s, { coord: { r: 4, c: 3 } })).events)
    expect(describeEvent(mine)).toBe(
      'Thumper planted at D5: the worm answers. 2 cells hit. Enemy a1 is Lost to the desert.',
    )
    const theirs = { ...mine, by: 'ai' as Side, sunk: [], friendly: [] }
    expect(describeEvent(theirs)).toBe(
      'Enemy thumper planted at D5: the worm answers. 2 cells hit.',
    )
    const friendly = {
      ...mine,
      sunk: [],
      friendly: [mine.friendly[0] ?? { coord: { r: 0, c: 0 }, ship: s.player.ships[0]! }],
    }
    expect(describeEvent(friendly)).toMatch(/It also hits 1 cell of your own fleet\.$/)
    const empty = { ...theirs, shots: theirs.shots.map((x) => ({ ...x, result: 'miss' as const })) }
    expect(describeEvent(empty)).toBe(
      'Enemy thumper planted at D5: the worm answers. No cells hit.',
    )
  })
})

describe('replay', () => {
  it('reproduces both powers exactly from the match record', () => {
    for (const faction of ['fremen', 'harkonnen'] as const) {
      const target: PowerTarget = { coord: { r: 2, c: 2 }, orientation: 'v' }
      let s = newGame([ship('p1', 2, 9, 0), ship('p2', 3, 0, 9, 'v')], 11, {
        playerFaction: faction,
      })
      // Ten quiet rounds, then the player's special, then the AI's.
      const empty = (side: Side, i: number): Coord => {
        const board = side === 'ai' ? s.ai : s.player
        for (let k = i; k < 100 + i; k++) {
          const c = { r: Math.floor((k % 100) / 10), c: k % 10 }
          if (!isStruck(board, c) && !board.rocks.some((x) => x.r === c.r && x.c === c.c)) return c
        }
        throw new Error()
      }
      for (let i = 0; i < 10 && s.phase !== 'over'; i++) {
        const a = playerFire(s, empty('ai', 50 + i * 3))
        if (!a.ok) throw new Error(a.reason)
        s = a.state
        if (s.phase === 'over') break
        const b = aiFire(s, empty('player', 40 + i * 7))
        if (!b.ok) throw new Error(b.reason)
        s = b.state
      }
      if (s.phase === 'over') continue
      const p = must(playerPower(s, target))
      s = p.state
      if (s.phase !== 'over')
        s = must(aiPower(s, { coord: { r: 6, c: 6 }, orientation: 'h' })).state
      expect(s.match.events.filter((e) => e.type === 'power')).toHaveLength(
        s.phase === 'over' && s.powers.ai === null ? 1 : 2,
      )
      expect(replayMatches(s.match)).toBe(true)
      const replayed = replayMatch(s.match)
      expect(replayed?.powers).toEqual(s.powers)
      expect(replayed?.player.struck).toEqual(s.player.struck)
      expect(replayed?.ai.struck).toEqual(s.ai.struck)
      expect(wormRecordErrors(s.match)).toEqual([])
    }
  })
})
