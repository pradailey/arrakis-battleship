import { describe, expect, it } from 'vitest'
import { canPlaceFleet, randomFleet, validatePlacement } from './board'
import { FLEET } from './fleet'
import { newGame } from './game'
import { fleetClearOfRocks, generateRocks, ROCK_COUNT, rocksForSeed, seedClearOf } from './rocks'
import { createRng } from './rng'
import { findClusters, largestCluster, MAX_CLUSTER } from './rockClusters'
import type { PlacedShip } from './types'

const keys = (cells: readonly { r: number; c: number }[]) => cells.map(({ r, c }) => `${r},${c}`)

const expectValidFleet = (
  fleet: readonly PlacedShip[],
  rocks: readonly { r: number; c: number }[],
) => {
  expect(fleet.map((s) => s.id)).toEqual(FLEET.map((s) => s.id))
  fleet.forEach((s, i) => expect(validatePlacement(fleet.slice(0, i), s, rocks)).toBeNull())
}

describe('rock generation', () => {
  it('exactly 8 rocks, no boulder over 4 cells, and the fleet always placeable across 1,000 seeds', () => {
    expect(ROCK_COUNT).toBe(8)
    expect(MAX_CLUSTER).toBe(4)
    for (let seed = 0; seed < 1000; seed++) {
      const rocks = rocksForSeed(seed)
      expect(rocks).toHaveLength(8)
      expect(largestCluster(rocks)).toBeLessThanOrEqual(4)
      expect(new Set(keys(rocks)).size).toBe(rocks.length)
      for (const { r, c } of rocks) {
        expect(r >= 0 && r < 10 && c >= 0 && c < 10).toBe(true)
      }
      expect(canPlaceFleet(rocks)).toBe(true)
      const player = randomFleet(createRng(seed + 1), FLEET, rocks)
      expectValidFleet(player, rocks)
      const state = newGame(player, seed)
      expectValidFleet(state.ai.ships, rocks)
    }
  })

  it('is deterministic per seed and varies between seeds', () => {
    expect(rocksForSeed(123)).toEqual(rocksForSeed(123))
    const layouts = new Set(Array.from({ length: 50 }, (_, s) => keys(rocksForSeed(s)).join(' ')))
    expect(layouts.size).toBeGreaterThan(45)
  })

  it('both boards get the identical rock layout, generated from the match seed', () => {
    for (const seed of [1, 42, 9999, 2 ** 31 + 5]) {
      const rocks = rocksForSeed(seed)
      const state = newGame(randomFleet(createRng(seed), FLEET, rocks), seed)
      expect(state.player.rocks).toEqual(rocks)
      expect(state.ai.rocks).toEqual(rocks)
      expect(state.match.rocks).toEqual(rocks)
      expect(state.match.seed).toBe(seed)
    }
  })

  it('newGame refuses a player fleet that sits on a rock', () => {
    const rocks = [{ r: 0, c: 0 }]
    const onRock: PlacedShip = { ...FLEET[4]!, origin: { r: 0, c: 0 }, orientation: 'h' }
    expect(() => newGame([onRock], 1, { rocks })).toThrow(/boulder/)
  })

  it('falls back to smaller boulders, then fewer rocks, when the fleet cannot fit, down to none', () => {
    const fillsBoard = Array.from({ length: 10 }, (_, i) => ({
      id: `r${i}`,
      name: 'Row',
      size: 10,
    }))
    expect(generateRocks(createRng(1), { specs: fillsBoard })).toEqual([])

    // Nine full-length ships fit only if every rock shares one row or column, which random
    // layouts of 8 rocks almost never do, so generation has to drop down to fewer rocks.
    const nineRows = fillsBoard.slice(0, 9)
    const counts = [0, 1, 2, 3, 4].map((seed) => {
      const rocks = generateRocks(createRng(seed), { specs: nineRows, attempts: 2 })
      expect(rocks.length).toBeGreaterThan(0)
      expect(canPlaceFleet(rocks, nineRows)).toBe(true)
      return rocks.length
    })
    expect(Math.min(...counts)).toBeLessThan(ROCK_COUNT)
    // Each failed layout costs a full backtracking search, so this test is slow on CI runners.
  }, 20_000)

  it('a cluster cap of 1 scatters 8 single rocks that never touch side by side', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rocks = generateRocks(createRng(seed), { maxCluster: 1 })
      expect(rocks).toHaveLength(8)
      expect(findClusters(rocks).every((g) => g.length === 1)).toBe(true)
    }
  })

  it('makes merged boulders of every size from 1 to 4 across seeds', () => {
    const sizes = new Set<number>()
    for (let seed = 0; seed < 200; seed++) {
      for (const g of findClusters(rocksForSeed(seed))) sizes.add(g.length)
    }
    expect([...sizes].sort()).toEqual([1, 2, 3, 4])
  })

  it('seedClearOf picks a seed whose rocks leave a remembered fleet in place', () => {
    const fleet = randomFleet(createRng(5))
    const seeds = createRng(77)
    const seed = seedClearOf(fleet, () => seeds.int(2 ** 31))
    expect(fleetClearOfRocks(fleet, rocksForSeed(seed))).toBe(true)
  })
})
