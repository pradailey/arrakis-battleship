import { describe, expect, it } from 'vitest'
import type { CellView, GameState, PlacedShip } from '../game'
import {
  createRng,
  newGame,
  POWER_UNLOCK_MOVES,
  powerArea,
  powerRecordErrors,
  replayMatches,
} from '../game'
import type { FactionId } from '../game/faction'
import type { ScoredTarget } from './powers'
import {
  bestPowerTarget,
  chooseAiMove,
  FRIENDLY_MARGIN,
  friendlyLoss,
  isUsefulTarget,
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

/** The AI side ('ai') plays `faction`'s opposite; moves per team fast-forwarded. */
function setup(faction: FactionId, moves: number, aiShips: PlacedShip[] = [ship('a1', 2, 0, 0)]) {
  const player = [ship('p1', 3, 9, 0), ship('p2', 2, 5, 5)]
  const s = newGame(player, 3, { rocks: [], playerFaction: faction })
  const state: GameState = {
    ...s,
    ai: { ...s.ai, ships: aiShips },
    moves: { player: moves, ai: moves },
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
  const scored = (gain: number, friendly: number, r: number): ScoredTarget => ({
    target: { coord: { r, c: 0 } },
    gain,
    friendly,
  })

  it('Hard avoids an area over its own ships unless the gain is clearly higher', () => {
    const clean = scored(2, 0, 1)
    expect(bestPowerTarget([clean, scored(2.5, 1, 2)])).toBe(clean)
    const worthIt = scored(2 + 1 + FRIENDLY_MARGIN + 0.1, 1, 3)
    expect(bestPowerTarget([clean, worthIt])).toBe(worthIt)
  })

  it('counts only afloat own cells as friendly loss, and none for the lasgun', () => {
    const s = setup('fremen', 0)
    expect(friendlyLoss(s.player, 'thumper', { coord: { r: 9, c: 1 } })).toBe(3)
    expect(friendlyLoss(s.player, 'lasgun', { coord: { r: 9, c: 1 }, orientation: 'h' })).toBe(0)
  })

  it('Easy picks a useful target and keeps its thumper off its own ships', () => {
    const s = setup('harkonnen', POWER_UNLOCK_MOVES)
    const view = blankView()
    for (let seed = 0; seed < 50; seed++) {
      const t = randomPowerTarget(view, s.ai, 'thumper', createRng(seed))
      if (!t) throw new Error('no target')
      expect(isUsefulTarget(view, 'thumper', t)).toBe(true)
      expect(powerArea('thumper', t)).toHaveLength(9)
      expect(friendlyLoss(s.ai, 'thumper', t)).toBe(0)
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
      it(`${difficulty} ${faction}: never fires the special before its 11th move`, () => {
        for (let moves = 0; moves < POWER_UNLOCK_MOVES; moves++) {
          const move = chooseAiMove(setup(faction, moves), 'player', difficulty, createRng(moves))
          expect(move.kind).toBe('shot')
        }
      })
    }
  }

  it('Easy fires the special on its 11th move', () => {
    const move = chooseAiMove(setup('fremen', POWER_UNLOCK_MOVES), 'ai', 'easy', createRng(2))
    expect(move.kind).toBe('power')
  })

  it('never fires a spent special', () => {
    const s = setup('fremen', 12)
    const spent: GameState = {
      ...s,
      powers: {
        ...s.powers,
        ai: {
          power: 'lasgun',
          move: 11,
          round: 11,
          target: { coord: { r: 0, c: 0 }, orientation: 'h' },
          hits: 0,
          friendlyHits: 0,
        },
      },
    }
    for (const difficulty of ['easy', 'hard'] as const)
      expect(chooseAiMove(spent, 'ai', difficulty, createRng(4)).kind).toBe('shot')
  })

  it('Hard sweeps the lasgun along a known hit line', () => {
    const s = setup('fremen', POWER_UNLOCK_MOVES, [ship('a1', 5, 3, 2)])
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
      it(`${difficulty} ${faction}: legal, at most once per team, and replayable`, () => {
        let used = 0
        for (let seed = 0; seed < 25; seed++) {
          const res = simulateGame(seed, difficulty, difficulty, faction)
          expect(res.illegalMoves).toBe(0)
          expect(powerRecordErrors(res.match)).toEqual([])
          expect(replayMatches(res.match)).toBe(true)
          const powers = res.match.events.filter((e) => e.type === 'power')
          for (const side of ['player', 'ai'] as const)
            expect(powers.filter((e) => e.by === side).length).toBeLessThanOrEqual(1)
          used += powers.length
        }
        expect(used).toBeGreaterThan(25)
      })
    }
  }
})
