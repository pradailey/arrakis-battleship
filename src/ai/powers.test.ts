import { describe, expect, it } from 'vitest'
import type { CellView, GameState, PlacedShip } from '../game'
import {
  createRng,
  newGame,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  powerArea,
  powerRecordErrors,
  replayMatches,
  thumperArea,
  thumperBlock,
  thumperBlocked,
  viewOf,
} from '../game'
import type { FactionId } from '../game/faction'
import type { ScoredTarget } from './powers'
import {
  bestPowerTarget,
  chooseAiMove,
  holdWastesCharge,
  isUsefulTarget,
  legalPowerTargets,
  randomPowerTarget,
  shipHeatmap,
} from './powers'
import { simulateGame } from './simulate'

const blankView = (): CellView[][] =>
  Array.from({ length: 10 }, () => Array<CellView>(10).fill('unknown'))

const ship = (id: string, size: number, r: number, c: number, o: 'h' | 'v' = 'h'): PlacedShip => ({
  id,
  name: id,
  size,
  origin: { r, c },
  orientation: o,
})

/**
 * The AI side ('ai') plays `faction`'s opposite; moves per team fast-forwarded and each team
 * holding `charges` special charges.
 */
function setup(
  faction: FactionId,
  moves: number,
  aiShips: PlacedShip[] = [ship('a1', 2, 0, 0)],
  charges = 1,
) {
  const player = [ship('p1', 3, 9, 0), ship('p2', 2, 5, 5)]
  const s = newGame(player, 3, { rocks: [], playerFaction: faction })
  const state: GameState = {
    ...s,
    ai: { ...s.ai, ships: aiShips },
    moves: { player: moves, ai: moves },
    charges: { player: charges, ai: charges },
    match: { ...s.match, fleets: { player, ai: aiShips } },
  }
  return state
}

describe('probability heatmap', () => {
  it('spreads each afloat ship over the cells it can occupy', () => {
    const heat = shipHeatmap(blankView(), [5, 4, 3, 3, 2])
    const total = heat.flat().reduce((a, b) => a + b, 0)
    expect(total).toBeCloseTo(17, 5)
    // Centre cells fit more placements than corners.
    expect(heat[4]![4]!).toBeGreaterThan(heat[0]![0]!)
  })

  it('gives no weight to fired, rock or sunk cells', () => {
    const view = blankView()
    view[2]![2] = 'miss'
    view[3]![3] = 'rock'
    view[4]![4] = 'sunk'
    view[5]![5] = 'hit'
    const heat = shipHeatmap(view, [3])
    for (const [r, c] of [
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
    ] as const)
      expect(heat[r]![c]).toBe(0)
  })

  it('weights cells next to a known hit far above open sea', () => {
    const view = blankView()
    view[5]![5] = 'hit'
    const heat = shipHeatmap(view, [3])
    expect(heat[5]![6]!).toBeGreaterThan(3 * heat[0]![9]!)
  })
})

describe('power target choice', () => {
  const scored = (gain: number, r: number): ScoredTarget => ({
    target: { coord: { r, c: 0 } },
    gain,
  })

  it('Hard takes the highest expected gain, with no own-ship check (no friendly fire)', () => {
    const top = scored(2.5, 2)
    expect(bestPowerTarget([scored(2, 1), top, scored(1, 3)])).toBe(top)
    expect(bestPowerTarget([])).toBeNull()
  })

  it('Easy picks a useful full-area target, even one over its own ships', () => {
    const s = setup('harkonnen', 10)
    const view = blankView()
    let overOwn = 0
    for (let seed = 0; seed < 200; seed++) {
      const t = randomPowerTarget(view, s.player, 'thumper', createRng(seed))
      if (!t) throw new Error('no target')
      expect(isUsefulTarget(view, 'thumper', t)).toBe(true)
      expect(powerArea('thumper', t)).toHaveLength(9)
      const area = thumperArea(t.coord)
      if (area.some((c) => c.r === 0 && c.c === 0)) overOwn++
    }
    // Its own ship a1 at A1 lies under some full areas: they are no longer avoided.
    expect(overOwn).toBeGreaterThan(0)
  })

  it('never aims a thumper over a sunken wreck while a clear centre exists', () => {
    const s = setup('harkonnen', 10)
    // The Fremen AI attacks the user's board, where p2 (F6-G6) is sunk.
    const struck = s.player.struck.map((row) => [...row])
    struck[5]![5] = true
    struck[5]![6] = true
    const player = { ...s.player, struck }
    const view = blankView()
    view[5]![5] = 'sunk'
    view[5]![6] = 'sunk'
    const legal = legalPowerTargets(view, player, 'thumper')
    expect(legal.length).toBeGreaterThan(0)
    for (const t of legal) expect(thumperBlocked('thumper', player, t)).toBe(false)
    for (let seed = 0; seed < 50; seed++) {
      const t = randomPowerTarget(view, player, 'thumper', createRng(seed))
      expect(t && thumperBlocked('thumper', player, t)).toBe(false)
    }
    const move = chooseAiMove({ ...s, player }, 'ai', 'hard', createRng(1))
    if (move.kind === 'power') expect(thumperBlocked('thumper', player, move.target)).toBe(false)
  })

  it('never aims a thumper over a rock while a clear centre exists', () => {
    const s = setup('harkonnen', 10)
    const player = { ...s.player, rocks: [{ r: 4, c: 4 }] }
    const view = viewOf(player)
    const legal = legalPowerTargets(view, player, 'thumper')
    expect(legal.length).toBeGreaterThan(0)
    for (const t of legal) expect(thumperBlock('thumper', player, t)).toBeNull()
    for (let seed = 0; seed < 50; seed++) {
      const t = randomPowerTarget(view, player, 'thumper', createRng(seed))
      expect(t && thumperBlock('thumper', player, t)).toBeNull()
    }
  })

  it('returns no target when every cell has been fired at', () => {
    const view = blankView().map((row) => row.map((): CellView => 'miss'))
    expect(randomPowerTarget(view, setup('fremen', 0).ai, 'lasgun', createRng(1))).toBeNull()
  })
})

describe('AI special timing', () => {
  for (const difficulty of ['easy', 'hard'] as const) {
    for (const faction of ['fremen', 'harkonnen'] as const) {
      it(`${difficulty} ${faction}: never fires the special without a charge`, () => {
        for (let moves = 0; moves < 3 * POWER_RECHARGE_MOVES; moves++) {
          const s = setup(faction, moves, undefined, 0)
          expect(chooseAiMove(s, 'player', difficulty, createRng(moves)).kind).toBe('shot')
          expect(chooseAiMove(s, 'ai', difficulty, createRng(moves)).kind).toBe('shot')
        }
      })
    }
  }

  it('Easy fires as soon as it holds a charge, at a random target', () => {
    const targets = new Set<string>()
    for (let seed = 0; seed < 20; seed++) {
      const move = chooseAiMove(
        setup('fremen', POWER_RECHARGE_MOVES),
        'ai',
        'easy',
        createRng(seed),
      )
      if (move.kind !== 'power') throw new Error('expected the special')
      targets.add(`${move.target.coord.r},${move.target.coord.c},${move.target.orientation}`)
    }
    expect(targets.size).toBeGreaterThan(5)
  })

  it('Hard holds a charge for a good target, but fires rather than waste a charge at the cap', () => {
    // Open sea: no target reaches HARD_MIN_GAIN, so one charge is held.
    const s = setup('fremen', POWER_RECHARGE_MOVES)
    expect(chooseAiMove(s, 'ai', 'hard', createRng(1)).kind).toBe('shot')
    // Two stored and the next move earns a third: Hard fires its best target.
    const full = setup('fremen', 2 * POWER_RECHARGE_MOVES + 6, undefined, POWER_MAX_CHARGES)
    expect(holdWastesCharge(full, 'ai')).toBe(true)
    expect(chooseAiMove(full, 'ai', 'hard', createRng(1)).kind).toBe('power')
    expect(holdWastesCharge(setup('fremen', 20, undefined, 1), 'ai')).toBe(false)
  })

  it('Hard sweeps the lasgun along a known hit line', () => {
    const s = setup('fremen', POWER_RECHARGE_MOVES, [ship('a1', 5, 3, 2)])
    // The Harkonnen AI has already hit two cells of the 5-ship on row 3.
    const player = s.player
    const struck = player.struck.map((row) => [...row])
    struck[3]![3] = true
    struck[3]![4] = true
    const withHits: GameState = {
      ...s,
      player: {
        ...player,
        ships: [ship('p1', 5, 3, 2), ship('p2', 4, 7, 0), ship('p3', 3, 0, 9, 'v')],
        struck,
      },
    }
    const move = chooseAiMove(withHits, 'ai', 'hard', createRng(5))
    if (move.kind !== 'power') throw new Error('expected the special')
    expect(move.target.orientation).toBe('h')
    expect(move.target.coord.r).toBe(3)
  })
})

describe('AI specials in simulated matches', () => {
  for (const difficulty of ['easy', 'hard'] as const) {
    for (const faction of ['fremen', 'harkonnen'] as const) {
      it(`${difficulty} ${faction}: legal, within its charges, recharged, and replayable`, () => {
        let repeated = 0
        for (let seed = 0; seed < 25; seed++) {
          const res = simulateGame(seed, difficulty, difficulty, faction)
          expect(res.illegalMoves).toBe(0)
          expect(powerRecordErrors(res.match)).toEqual([])
          expect(replayMatches(res.match)).toBe(true)
          const powers = res.match.events.filter((e) => e.type === 'power')
          for (const side of ['player', 'ai'] as const) {
            const moves = powers.filter((e) => e.by === side).map((e) => e.move)
            // The n-th use needs n charges, and the n-th charge comes on move 7n at the earliest.
            moves.forEach((m, i) => expect(m).toBeGreaterThan((i + 1) * POWER_RECHARGE_MOVES))
            if (moves.length > 1) repeated++
          }
        }
        expect(repeated).toBeGreaterThan(10)
      })
    }
  }
})
