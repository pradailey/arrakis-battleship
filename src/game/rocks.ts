import { canPlaceFleet, cellsOf, inBounds, isRock } from './board'
import { FLEET } from './fleet'
import type { Rng } from './rng'
import { createRng } from './rng'
import { largestCluster, MAX_CLUSTER } from './rockClusters'
import type { Coord, PlacedShip, ShipSpec } from './types'
import { BOARD_SIZE } from './types'

/** Rocks on each board. Both boards share one layout. */
export const ROCK_COUNT = 8
/** Random layouts tried per rock count and cluster cap before the next fallback. */
export const ROCK_ATTEMPTS = 50

/** Rocks use their own stream derived from the match seed, so they never shift the AI fleet. */
const ROCK_SALT = 0x9e3779b9

export type RockOptions = {
  readonly count?: number
  /** Largest boulder allowed, in cells. */
  readonly maxCluster?: number
  readonly specs?: readonly ShipSpec[]
  readonly attempts?: number
}

const ORTHOGONAL = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/** Splits `count` into boulder sizes of 1..cap, largest first chance at the start. */
function clusterSizes(rng: Rng, count: number, cap: number): number[] {
  const sizes: number[] = []
  for (let left = count; left > 0;) {
    const size = 1 + rng.int(Math.min(cap, left))
    sizes.push(size)
    left -= size
  }
  return sizes
}

/** Grows one boulder of `size` cells from a random free cell. Null if it gets boxed in. */
function growCluster(rng: Rng, size: number, taken: readonly Coord[]): Coord[] | null {
  const start = { r: rng.int(BOARD_SIZE), c: rng.int(BOARD_SIZE) }
  if (isRock(taken, start)) return null
  const cluster = [start]
  while (cluster.length < size) {
    const options = cluster
      .flatMap(({ r, c }) => ORTHOGONAL.map(([dr, dc]) => ({ r: r + dr, c: c + dc })))
      .filter((p) => inBounds(p) && !isRock(taken, p) && !isRock(cluster, p))
    if (options.length === 0) return null
    cluster.push(options[rng.int(options.length)]!)
  }
  return cluster
}

/** One random layout: boulders grown one by one. Boulders that land touching merge. */
function scatter(rng: Rng, count: number, cap: number): Coord[] | null {
  const rocks: Coord[] = []
  for (const size of clusterSizes(rng, count, cap)) {
    const cluster = growCluster(rng, size, rocks)
    if (!cluster) return null
    rocks.push(...cluster)
  }
  return rocks
}

/**
 * Places `count` rocks (default ROCK_COUNT) in boulders of at most `maxCluster` cells so the
 * fleet still fits. Each step gets `attempts` random layouts. If none works, it falls back to
 * smaller boulders (down to single rocks), then to one rock fewer, down to no rocks at all.
 */
export function generateRocks(rng: Rng, options: RockOptions = {}): Coord[] {
  const {
    count = ROCK_COUNT,
    maxCluster = MAX_CLUSTER,
    specs = FLEET,
    attempts = ROCK_ATTEMPTS,
  } = options
  for (let n = count; n > 0; n--) {
    for (let cap = Math.min(maxCluster, n); cap > 0; cap--) {
      for (let attempt = 0; attempt < attempts; attempt++) {
        const rocks = scatter(rng, n, cap)
        if (rocks && largestCluster(rocks) <= cap && canPlaceFleet(rocks, specs)) return rocks
      }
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
