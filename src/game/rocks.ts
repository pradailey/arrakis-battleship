import { canPlaceFleet, cellsOf, isRock } from './board'
import { FLEET } from './fleet'
import type { Rng } from './rng'
import { createRng } from './rng'
import type { Coord, PlacedShip, ShipSpec } from './types'
import { BOARD_SIZE } from './types'

export const MIN_ROCKS = 4
export const MAX_ROCKS = 6
/** Random layouts tried at each rock count before falling back to one rock fewer. */
export const ROCK_ATTEMPTS = 50

/** Rocks use their own stream derived from the match seed, so they never shift the AI fleet. */
const ROCK_SALT = 0x9e3779b9

export type RockOptions = {
  readonly min?: number
  readonly max?: number
  readonly specs?: readonly ShipSpec[]
  readonly attempts?: number
}

function scatter(rng: Rng, count: number): Coord[] {
  const rocks: Coord[] = []
  while (rocks.length < count) {
    const coord = { r: rng.int(BOARD_SIZE), c: rng.int(BOARD_SIZE) }
    if (!isRock(rocks, coord)) rocks.push(coord)
  }
  return rocks
}

/**
 * Scatters min..max rocks so that the fleet still fits. If no layout fits after
 * `attempts` tries (default ROCK_ATTEMPTS), it tries again with one rock fewer, down to no rocks at all.
 */
export function generateRocks(rng: Rng, options: RockOptions = {}): Coord[] {
  const { min = MIN_ROCKS, max = MAX_ROCKS, specs = FLEET, attempts = ROCK_ATTEMPTS } = options
  const wanted = min + rng.int(max - min + 1)
  for (let count = wanted; count > 0; count--) {
    for (let attempt = 0; attempt < attempts; attempt++) {
      const rocks = scatter(rng, count)
      if (canPlaceFleet(rocks, specs)) return rocks
    }
  }
  return []
}

/** The match's rock layout. Both boards use it. */
export const rocksForSeed = (seed: number): Coord[] =>
  generateRocks(createRng((seed ^ ROCK_SALT) >>> 0))

export const fleetClearOfRocks = (ships: readonly PlacedShip[], rocks: readonly Coord[]) =>
  ships.every((ship) => cellsOf(ship).every((cell) => !isRock(rocks, cell)))

/**
 * Picks a match seed whose rocks leave a remembered fleet where it is, so "Play again" can keep
 * the player's layout. Gives up after `attempts` seeds and returns the last one.
 */
export function seedClearOf(
  ships: readonly PlacedShip[],
  nextSeed: () => number,
  attempts = 100,
): number {
  let seed = nextSeed()
  for (let i = 1; i < attempts && !fleetClearOfRocks(ships, rocksForSeed(seed)); i++) {
    seed = nextSeed()
  }
  return seed
}
