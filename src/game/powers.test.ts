import { describe, expect, it } from 'vitest'
import { isStruck, isSunk } from './board'
import type { GameEvent, GameState } from './game'
import { aiFire, aiPower, newGame, playerFire, playerPower, powerBlocked } from './game'
import type { FactionId } from './faction'
import { shotTally } from './match'
import { describeEvent } from './messages'
import type { PowerTarget } from './powers'
import {
  chargeEarned,
  chargeTooltip,
  FACTION_POWER,
  FACTION_WEAPON,
  lasgunLine,
  lockTooltip,
  movesUntilCharge,
  NORMAL_WEAPONS,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  POWERS,
  thumperArea,
  WRECK_BLOCKED_TEXT,
  ROCK_BLOCKED_TEXT,
  thumperBlock,
  thumperBlockText,
  thumperBlocked,
} from './powers'
import { powerRecordErrors, replayMatch, replayMatches } from './replay'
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
  /** Special charges each team holds. */
  charges?: number
  /** Enemy (AI) board cells already fired on. */
  aiStruck?: Coord[]
}

/**
 * A match with hand-placed fleets on both boards, fast-forwarded to `moves` moves per team, each
 * team holding `charges` special charges.
 */
function setup({
  player = [ship('p1', 2, 9, 0)],
  ai = [ship('a1', 2, 9, 0)],
  rocks = [],
  faction = 'fremen',
  moves = 10,
  aiMoves = moves,
  charges = 1,
  aiStruck = [],
}: Setup = {}): GameState {
  const s = newGame(player, 7, { rocks, playerFaction: faction })
  const struck = s.ai.struck.map((row) => [...row])
  for (const { r, c } of aiStruck) struck[r]![c] = true
  return {
    ...s,
    ai: { ...s.ai, ships: ai, struck },
    moves: { player: moves, ai: aiMoves },
    charges: { player: charges, ai: charges },
    match: { ...s.match, fleets: { player, ai } },
  }
}

/** Cells nobody's test ship uses, for quiet shots: rows 0-2 scanned left to right. */
const quietCell = (i: number): Coord => ({ r: Math.floor(i / 10) % 3, c: i % 10 })

const must = (res: ReturnType<typeof playerPower>) => {
  if (!res.ok) throw new Error(`unexpected invalid move: ${res.reason}`)
  return res
}

/** The first centre `by`'s special may be aimed at (a Thumper's area clear of rocks and wrecks). */
const openCentre = (s: GameState, by: Side): Coord => {
  const enemy = by === 'player' ? s.ai : s.player
  const power = s.match.factions[by] === 'fremen' ? 'thumper' : 'lasgun'
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (thumperBlock(power, enemy, { coord: { r, c } }) === null) return { r, c }
    }
  }
  throw new Error('no open centre')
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

describe('charges and recharge', () => {
  it('keeps the recharge interval and the cap in exported constants', () => {
    expect(POWER_RECHARGE_MOVES).toBe(7)
    expect(POWER_MAX_CHARGES).toBe(2)
  })

  it('a new match starts with no charge and the special locked', () => {
    const s = newGame([ship('p1', 2, 9, 0)], 7)
    expect(s.charges).toEqual({ player: 0, ai: 0 })
    expect(s.powers).toEqual({ player: [], ai: [] })
    expect(powerBlocked(s, 'player')).toBe('power-locked')
    expect(playerPower(s, { coord: { r: 4, c: 4 } })).toEqual({ ok: false, reason: 'power-locked' })
  })

  it('earns one charge on every 7th move (7, 14, 21...), shots and specials both counting', () => {
    expect(Array.from({ length: 22 }, (_, m) => chargeEarned(m))).toEqual(
      Array.from({ length: 22 }, (_, m) => m === 7 || m === 14 || m === 21),
    )
    // Each move is a fresh state at `moves` moves made: the next shot is move moves + 1.
    for (let moves = 0; moves < 21; moves++) {
      const res = playerFire(setup({ moves, charges: 0, ai: [ship('a1', 2, 9, 9)] }), {
        r: 5,
        c: 5,
      })
      if (!res.ok) throw new Error(res.reason)
      expect(res.state.charges.player).toBe((moves + 1) % 7 === 0 ? 1 : 0)
      expect(res.state.charges.ai).toBe(0)
    }
  })

  it('earns charges across a real run of shots and stores them, capped at 2', () => {
    let s = setup({ moves: 0, charges: 0, ai: [ship('a1', 2, 9, 9)] })
    const seen: number[] = []
    for (let i = 0; i < 22; i++) {
      const res = playerFire(
        { ...s, phase: 'player-turn', wormSign: { player: null, ai: null } },
        quietCell(i),
      )
      if (!res.ok) throw new Error(res.reason)
      s = res.state
      seen.push(s.charges.player)
    }
    // Moves 1-6: 0, moves 7-13: 1, moves 14-22: 2 (move 21's charge is lost at the cap).
    expect(seen).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2])
  })

  it('counts the moves to the next charge from 7 down to 1, with "1 move" for one', () => {
    expect(Array.from({ length: 15 }, (_, m) => movesUntilCharge(m))).toEqual([
      7, 6, 5, 4, 3, 2, 1, 7, 6, 5, 4, 3, 2, 1, 7,
    ])
    expect([7, 6, 5, 4, 3, 2, 1].map(lockTooltip)).toEqual([
      'Available in 7 moves',
      'Available in 6 moves',
      'Available in 5 moves',
      'Available in 4 moves',
      'Available in 3 moves',
      'Available in 2 moves',
      'Available in 1 move',
    ])
    expect(chargeTooltip(1)).toBe('1 charge ready (max 2)')
    expect(chargeTooltip(2)).toBe('2 charges ready (max 2)')
  })

  it('spends one charge per special and never earns one on the move that spends one', () => {
    // Move 7 is a special: it spends the stored charge and earns nothing.
    const spend = must(playerPower(setup({ moves: 6, charges: 1 }), { coord: { r: 4, c: 4 } }))
    expect(spend.state.moves.player).toBe(7)
    expect(spend.state.charges.player).toBe(0)
    // Move 14 is a special with two stored: one is left, none is added.
    const second = must(playerPower(setup({ moves: 13, charges: 2 }), { coord: { r: 4, c: 4 } }))
    expect(second.state.moves.player).toBe(14)
    expect(second.state.charges.player).toBe(1)
    // A rejected special costs nothing.
    expect(playerPower(setup({ moves: 3, charges: 0 }), { coord: { r: 4, c: 4 } }).ok).toBe(false)
  })

  it('two stored charges allow two specials, and a third is locked until the next charge', () => {
    let s = setup({ moves: 14, charges: 2, ai: [ship('a1', 2, 9, 9)] })
    s = must(playerPower(s, { coord: { r: 1, c: 1 } })).state
    expect(s.charges.player).toBe(1)
    s = must(playerPower({ ...s, phase: 'player-turn' }, { coord: { r: 1, c: 5 } })).state
    expect(s.charges.player).toBe(0)
    expect(s.powers.player.map((u) => u.move)).toEqual([15, 16])
    const third = playerPower({ ...s, phase: 'player-turn' }, { coord: { r: 5, c: 5 } })
    expect(third).toEqual({ ok: false, reason: 'power-locked' })
  })

  it('a rejected power does not use the turn or count as a move', () => {
    const s = setup({ moves: 3, charges: 0 })
    expect(playerPower(s, { coord: { r: 4, c: 4 } }).ok).toBe(false)
    const shot = playerFire(s, { r: 0, c: 0 })
    expect(shot.ok && shot.state.moves.player).toBe(4)
  })

  it('rejects malformed targets', () => {
    const s = setup({ faction: 'harkonnen' })
    expect(playerPower(s, { coord: { r: 10, c: 0 }, orientation: 'h' }).ok).toBe(false)
    expect(playerPower(s, { coord: { r: 0, c: 0 } }).ok).toBe(false)
    expect(playerPower(setup(), { coord: { r: -1, c: 0 } }).ok).toBe(false)
  })

  it('each side uses its own faction power and its own charges', () => {
    expect(FACTION_POWER).toEqual({ fremen: 'thumper', harkonnen: 'lasgun' })
    const s = { ...setup({ faction: 'harkonnen' }), phase: 'ai-turn' as const }
    const res = aiPower(s, { coord: { r: 4, c: 4 } })
    expect(res.ok && powerEvent(res.events).power).toBe('thumper')
    expect(res.ok && res.state.charges).toEqual({ player: 1, ai: 0 })
  })

  it('the record check rejects a special used with no charge', () => {
    const s = setup({ moves: 0, charges: 0 })
    const forged = {
      ...s.match,
      events: [
        {
          type: 'power' as const,
          round: 1,
          by: 'player' as const,
          power: 'thumper' as const,
          target: { coord: { r: 4, c: 4 } },
          move: 1,
          shots: [],
          landed: true,
        },
      ],
    }
    expect(powerRecordErrors(forged).join(' ')).toMatch(/no charge/)
  })
})

describe('Thumper Strike', () => {
  it('hits ship segments in the 3x3 on the enemy board only', () => {
    const s = setup({
      player: [ship('p1', 3, 4, 3)],
      ai: [ship('a1', 2, 3, 4, 'v'), ship('a2', 2, 9, 0)],
      rocks: [{ r: 6, c: 5 }],
    })
    const res = must(playerPower(s, { coord: { r: 4, c: 4 } }))
    const e = powerEvent(res.events)
    expect(keys(e.area)).toEqual(keys(thumperArea({ r: 4, c: 4 })))
    // The rock at (6,5) is just outside the area: all 9 cells are new shots on the enemy board.
    expect(e.shots).toHaveLength(9)
    expect(
      e.shots
        .filter((x) => x.result !== 'miss')
        .map((x) => key(x.coord))
        .sort(),
    ).toEqual(['3,4', '4,4'])
    expect(isSunk(res.state.ai, s.ai.ships[0]!)).toBe(true)
    // Own fleet: p1 covers (4,3),(4,4),(4,5), the same cells as the area, and is untouched.
    expect(e.sunk.map((x) => `${x.side}:${x.ship.id}`)).toEqual(['ai:a1'])
    expect(res.state.player.struck).toEqual(s.player.struck)
    expect(isSunk(res.state.player, s.player.ships[0]!)).toBe(false)
    expect(isStruck(res.state.ai, { r: 6, c: 5 })).toBe(false)
    expect(res.state.powers.player).toEqual([
      { power: 'thumper', move: 11, round: s.round, target: { coord: { r: 4, c: 4 } }, hits: 2 },
    ])
    expect(e).not.toHaveProperty('friendly')
  })

  it("never damages the user's own board, wherever it is planted", () => {
    // The user's fleet sits on the same cells as the enemy's, so every area covers both.
    const fleet = [ship('s1', 5, 0, 0), ship('s2', 4, 2, 3, 'v'), ship('s3', 3, 7, 7)]
    for (const faction of ['fremen', 'harkonnen'] as const) {
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const s = setup({ player: fleet, ai: fleet, faction })
          const target: PowerTarget = { coord: { r, c }, orientation: (r + c) % 2 ? 'h' : 'v' }
          const res = must(playerPower(s, target))
          expect(res.state.player).toEqual(s.player)
          expect(res.state.winner).not.toBe('ai')
          // The AI's thumper or lasgun spares its own fleet the same way.
          const theirs = must(aiPower({ ...s, phase: 'ai-turn' }, target))
          expect(theirs.state.ai).toEqual(s.ai)
        }
      }
    }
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
      uses: 1,
      move: 13,
      hits: 1,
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

  it("a thumper over both last ships wins: the user's own last ship is spared", () => {
    const s = setup({ player: [ship('p1', 2, 0, 0)], ai: [ship('a1', 2, 1, 0)] })
    const res = must(playerPower(s, { coord: { r: 0, c: 0 } }))
    expect(res.state.winner).toBe('player')
    expect(res.events.at(-1)).toEqual({ type: 'game-over', winner: 'player' })
  })

  it("a thumper over only the user's own last ship does not end the match", () => {
    const s = setup({ player: [ship('p1', 2, 0, 0)], ai: [ship('a1', 2, 9, 0)] })
    const res = must(playerPower(s, { coord: { r: 0, c: 0 } }))
    expect(res.state.phase).toBe('ai-turn')
    expect(res.state.winner).toBeNull()
    expect(isStruck(res.state.player, { r: 0, c: 0 })).toBe(false)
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
    expect(res.state.powers.player.at(-1)).toMatchObject({ move: 15, hits: 0 })
    expect(res.state.charges.player).toBe(0)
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
    const theirs = { ...mine, by: 'ai' as Side, sunk: [] }
    expect(describeEvent(theirs)).toBe(
      'Enemy thumper planted at D5: the worm answers. 2 cells hit.',
    )
    // No friendly fire, so the log never reports hits on the attacker's own fleet.
    const over = setup({ ai: [ship('a1', 2, 3, 3)], player: [ship('p1', 2, 3, 3)] })
    const both = powerEvent(must(playerPower(over, { coord: { r: 4, c: 3 } })).events)
    expect(describeEvent(both)).not.toMatch(/own fleet/)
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
      const aim = { ...target, coord: openCentre(s, 'player') }
      const p = must(playerPower(s, aim))
      s = p.state
      if (s.phase !== 'over')
        s = must(aiPower(s, { coord: openCentre(s, 'ai'), orientation: 'h' })).state
      expect(s.match.events.filter((e) => e.type === 'power')).toHaveLength(
        s.phase === 'over' && s.powers.ai.length === 0 ? 1 : 2,
      )
      expect(replayMatches(s.match)).toBe(true)
      const replayed = replayMatch(s.match)
      expect(replayed?.powers).toEqual(s.powers)
      expect(replayed?.charges).toEqual(s.charges)
      expect(replayed?.player.struck).toEqual(s.player.struck)
      expect(replayed?.ai.struck).toEqual(s.ai.struck)
      expect(wormRecordErrors(s.match)).toEqual([])
    }
  })
})

describe('no worm over wrecks (Thumper)', () => {
  // a1 at A1-B1 is already sunk; a2 is afloat far away.
  const wrecked = (faction: FactionId = 'fremen') =>
    setup({
      faction,
      ai: [ship('a1', 2, 0, 0), ship('a2', 3, 9, 5)],
      aiStruck: [
        { r: 0, c: 0 },
        { r: 0, c: 1 },
      ],
    })

  it('rejects a centre whose 3x3 area overlaps a sunk ship, with the wreck message', () => {
    const s = wrecked()
    expect(WRECK_BLOCKED_TEXT).toBe('A sunken wreck blocks the worm')
    for (const coord of [
      { r: 0, c: 0 },
      { r: 1, c: 1 },
      { r: 1, c: 2 },
      { r: 0, c: 2 },
    ]) {
      expect(thumperBlocked('thumper', s.ai, { coord })).toBe(true)
      expect(playerPower(s, { coord })).toEqual({ ok: false, reason: 'wreck-blocked' })
    }
    // One cell further out, the area clears the wreck.
    for (const coord of [
      { r: 2, c: 2 },
      { r: 0, c: 3 },
      { r: 2, c: 0 },
    ]) {
      expect(thumperBlocked('thumper', s.ai, { coord })).toBe(false)
      expect(playerPower(s, { coord }).ok).toBe(true)
    }
  })

  it('only counts sunk ships: a hit ship that is still afloat does not block', () => {
    const s = setup({ ai: [ship('a1', 3, 0, 0), ship('a2', 2, 9, 5)], aiStruck: [{ r: 0, c: 0 }] })
    expect(thumperBlocked('thumper', s.ai, { coord: { r: 1, c: 1 } })).toBe(false)
  })

  it('never blocks the Lasgun', () => {
    const s = wrecked('harkonnen')
    expect(thumperBlocked('lasgun', s.ai, { coord: { r: 0, c: 0 }, orientation: 'h' })).toBe(false)
    expect(playerPower(s, { coord: { r: 0, c: 4 }, orientation: 'h' }).ok).toBe(true)
  })

  it('a blocked centre costs no charge, no move and no turn', () => {
    const s = wrecked()
    const res = playerPower(s, { coord: { r: 1, c: 1 } })
    expect(res.ok).toBe(false)
    expect(s.charges.player).toBe(1)
    expect(s.phase).toBe('player-turn')
  })

  it('falls back to any centre when every one overlaps a wreck, skipping the wreck cells', () => {
    // Sunk ships fill rows 1, 4, 7 and 9, so every 3x3 area touches one; a3 is afloat on row 5.
    const rows = [1, 4, 7, 9]
    const wrecks = rows.flatMap((r) => [ship(`w${r}a`, 5, r, 0), ship(`w${r}b`, 5, r, 5)])
    const s = setup({
      ai: [...wrecks, ship('a3', 2, 5, 0)],
      aiStruck: rows.flatMap((r) => Array.from({ length: 10 }, (_, c) => ({ r, c }))),
    })
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++)
        expect(thumperBlocked('thumper', s.ai, { coord: { r, c } })).toBe(false)
    }
    const res = must(playerPower(s, { coord: { r: 5, c: 1 } }))
    const e = powerEvent(res.events)
    expect(e.area).toHaveLength(9)
    // Row 4 is wreck: skipped. Rows 5 and 6 are fired on, sinking a3.
    expect(keys(e.shots.map((x) => x.coord))).toEqual(
      keys([
        { r: 5, c: 0 },
        { r: 5, c: 1 },
        { r: 5, c: 2 },
        { r: 6, c: 0 },
        { r: 6, c: 1 },
        { r: 6, c: 2 },
      ]),
    )
    expect(e.sunk.map((x) => x.ship.id)).toEqual(['a3'])
  })
})

describe('rocks block the worm (Thumper)', () => {
  const rocky = (faction: FactionId = 'fremen') =>
    setup({ faction, ai: [ship('a1', 2, 9, 5)], rocks: [{ r: 4, c: 4 }] })

  it('rejects every centre whose 3x3 area holds a rock, with the rock message', () => {
    const s = rocky()
    expect(ROCK_BLOCKED_TEXT).toBe('Rock blocks the worm')
    expect(thumperBlockText('rock')).toBe('Rock blocks the worm')
    expect(thumperBlockText('wreck')).toBe(WRECK_BLOCKED_TEXT)
    for (let r = 3; r <= 5; r++) {
      for (let c = 3; c <= 5; c++) {
        expect(thumperBlock('thumper', s.ai, { coord: { r, c } })).toBe('rock')
        expect(playerPower(s, { coord: { r, c } })).toEqual({ ok: false, reason: 'rock-blocked' })
      }
    }
    for (const coord of [
      { r: 2, c: 4 },
      { r: 4, c: 6 },
      { r: 6, c: 6 },
    ]) {
      expect(thumperBlock('thumper', s.ai, { coord })).toBeNull()
      expect(playerPower(s, { coord }).ok).toBe(true)
    }
  })

  it('reports the rock first when an area touches both a rock and a wreck', () => {
    const s = setup({
      ai: [ship('a1', 2, 3, 2), ship('a2', 2, 9, 5)],
      rocks: [{ r: 4, c: 4 }],
      aiStruck: [
        { r: 3, c: 2 },
        { r: 3, c: 3 },
      ],
    })
    expect(thumperBlock('thumper', s.ai, { coord: { r: 4, c: 3 } })).toBe('rock')
    expect(thumperBlock('thumper', s.ai, { coord: { r: 3, c: 1 } })).toBe('wreck')
  })

  it('a rock-blocked centre costs no charge and no turn, for the player and the AI', () => {
    const s = rocky()
    expect(playerPower(s, { coord: { r: 4, c: 4 } }).ok).toBe(false)
    expect(s.charges.player).toBe(1)
    const ai = setup({ faction: 'harkonnen', rocks: [{ r: 4, c: 4 }] })
    // The Fremen AI is held to the same rule on the human player's rocky dunes.
    expect(aiPower({ ...ai, phase: 'ai-turn' }, { coord: { r: 4, c: 4 } })).toEqual({
      ok: false,
      reason: 'rock-blocked',
    })
  })

  it('never blocks the Lasgun: its beam still passes over rocks', () => {
    const s = rocky('harkonnen')
    expect(thumperBlock('lasgun', s.ai, { coord: { r: 4, c: 4 }, orientation: 'h' })).toBeNull()
    const res = must(playerPower(s, { coord: { r: 4, c: 4 }, orientation: 'h' }))
    const e = powerEvent(res.events)
    expect(e.shots.some((x) => x.coord.r === 4 && x.coord.c === 4)).toBe(false)
    expect(e.shots.length).toBe(8)
  })

  it('falls back to any centre when every one touches a rock or a wreck, skipping both', () => {
    // Rocks fill rows 1, 4 and 7, a wreck fills row 9: every 3x3 area touches one. a3 is on row 5.
    const rocks = [1, 4, 7].flatMap((r) => Array.from({ length: 10 }, (_, c) => ({ r, c })))
    const s = setup({
      ai: [ship('w9a', 5, 9, 0), ship('w9b', 5, 9, 5), ship('a3', 2, 5, 0)],
      rocks,
      aiStruck: Array.from({ length: 10 }, (_, c) => ({ r: 9, c })),
    })
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++)
        expect(thumperBlock('thumper', s.ai, { coord: { r, c } })).toBeNull()
    }
    const res = must(playerPower(s, { coord: { r: 5, c: 1 } }))
    const e = powerEvent(res.events)
    // Row 4 is rock: skipped. Rows 5 and 6 are fired on, sinking a3.
    expect(keys(e.shots.map((x) => x.coord))).toEqual(
      keys([
        { r: 5, c: 0 },
        { r: 5, c: 1 },
        { r: 5, c: 2 },
        { r: 6, c: 0 },
        { r: 6, c: 1 },
        { r: 6, c: 2 },
      ]),
    )
    expect(e.sunk.map((x) => x.ship.id)).toEqual(['a3'])
    expect(isStruck(res.state.ai, { r: 4, c: 1 })).toBe(false)
  })
})

describe('e2e fixtures', () => {
  it('seed 4242 puts the enemy Ornithopter on G1-G2 (the wreck e2e test relies on it)', () => {
    const s = newGame([ship('p1', 2, 9, 0)], 4242)
    const orni = s.ai.ships.find((x) => x.size === 2)
    expect(orni?.origin).toEqual({ r: 0, c: 6 })
    expect(orni?.orientation).toBe('v')
  })
})
