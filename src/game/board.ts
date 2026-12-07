import { FLEET } from './fleet'
import type { Rng } from './rng'
import type {
  Board,
  BoardView,
  CellView,
  Coord,
  Orientation,
  PlacedShip,
  ShipSpec,
  ShotResult,
} from './types'
import { BOARD_SIZE } from './types'

export type PlacementError = 'out-of-bounds' | 'rock' | 'overlap'
export type FireOutcome =
  | { ok: true; board: Board; result: ShotResult; ship?: PlacedShip }
  | { ok: false; reason: 'out-of-bounds' | 'repeat' }

export const inBounds = ({ r, c }: Coord): boolean =>
  Number.isInteger(r) && Number.isInteger(c) && r >= 0 && c >= 0 && r < BOARD_SIZE && c < BOARD_SIZE

export const sameCoord = (a: Coord, b: Coord): boolean => a.r === b.r && a.c === b.c

export function shipCells(origin: Coord, orientation: Orientation, size: number): Coord[] {
  return Array.from({ length: size }, (_, i) =>
    orientation === 'h' ? { r: origin.r, c: origin.c + i } : { r: origin.r + i, c: origin.c },
  )
}

export const cellsOf = (ship: PlacedShip): Coord[] =>
  shipCells(ship.origin, ship.orientation, ship.size)

export function emptyBoard(rocks: readonly Coord[] = []): Board {
  return {
    ships: [],
    rocks: [...rocks],
    struck: Array.from({ length: BOARD_SIZE }, () => Array<boolean>(BOARD_SIZE).fill(false)),
  }
}

export function shipAt(board: Board, coord: Coord): PlacedShip | undefined {
  return board.ships.find((s) => cellsOf(s).some((cell) => sameCoord(cell, coord)))
}

export const isRock = (rocks: readonly Coord[], coord: Coord): boolean =>
  rocks.some((rock) => sameCoord(rock, coord))

export const isMissResult = (result: ShotResult): boolean => result === 'miss' || result === 'rock'

export function validatePlacement(
  ships: readonly PlacedShip[],
  candidate: PlacedShip,
  rocks: readonly Coord[] = [],
): PlacementError | null {
  const cells = cellsOf(candidate)
  // A boulder under the ship is the more useful message, even if the ship also runs off the edge.
  if (cells.some((cell) => isRock(rocks, cell))) return 'rock'
  if (!cells.every(inBounds)) return 'out-of-bounds'
  const others = ships.filter((s) => s.id !== candidate.id)
  const taken = new Set(others.flatMap(cellsOf).map(({ r, c }) => r * BOARD_SIZE + c))
  if (cells.some(({ r, c }) => taken.has(r * BOARD_SIZE + c))) return 'overlap'
  return null
}

/** Adds or replaces (by id) a ship. Returns the error instead of a board when invalid. */
export function placeShip(
  board: Board,
  candidate: PlacedShip,
): { ok: true; board: Board } | { ok: false; reason: PlacementError } {
  const error = validatePlacement(board.ships, candidate, board.rocks)
  if (error) return { ok: false, reason: error }
  const ships = [...board.ships.filter((s) => s.id !== candidate.id), candidate]
  return { ok: true, board: { ...board, ships } }
}

/**
 * Deterministic backtracking search for a legal layout of the whole fleet around the rocks.
 * Returns null when no layout exists.
 */
export function findFleetPlacement(
  rocks: readonly Coord[],
  specs: readonly ShipSpec[] = FLEET,
): PlacedShip[] | null {
  const taken = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => false)
  for (const { r, c } of rocks) if (inBounds({ r, c })) taken[r * BOARD_SIZE + c] = true
  let free = taken.filter((t) => !t).length
  const order = [...specs].sort((a, b) => b.size - a.size)
  const slots = BOARD_SIZE * BOARD_SIZE * 2
  const placed: PlacedShip[] = []

  const candidateAt = (spec: ShipSpec, slot: number): PlacedShip => {
    const orientation: Orientation = slot < BOARD_SIZE * BOARD_SIZE ? 'h' : 'v'
    const cell = slot % (BOARD_SIZE * BOARD_SIZE)
    return {
      ...spec,
      orientation,
      origin: { r: Math.floor(cell / BOARD_SIZE), c: cell % BOARD_SIZE },
    }
  }
  const fits = (cells: readonly Coord[]) =>
    cells.every((cell) => inBounds(cell) && !taken[cell.r * BOARD_SIZE + cell.c])
  const mark = (cells: readonly Coord[], value: boolean) => {
    for (const { r, c } of cells) taken[r * BOARD_SIZE + c] = value
    free += value ? -cells.length : cells.length
  }

  // Ships of equal size are interchangeable, so each one starts after the previous one's slot.
  const place = (i: number, remaining: number, minSlot: number): boolean => {
    const spec = order[i]
    if (!spec) return true
    if (remaining > free) return false
    const next = order[i + 1]
    for (let slot = minSlot; slot < slots; slot++) {
      const candidate = candidateAt(spec, slot)
      const cells = cellsOf(candidate)
      if (!fits(cells)) continue
      mark(cells, true)
      placed.push(candidate)
      const nextMin = next && next.size === spec.size ? slot + 1 : 0
      if (place(i + 1, remaining - spec.size, nextMin)) return true
      placed.pop()
      mark(cells, false)
    }
    return false
  }

  const total = specs.reduce((sum, s) => sum + s.size, 0)
  if (!place(0, total, 0)) return null
  return order
    .map((spec, i) => ({ spec, ship: placed[i]! }))
    .sort((a, b) => specs.indexOf(a.spec) - specs.indexOf(b.spec))
    .map(({ ship }) => ship)
}

export const canPlaceFleet = (rocks: readonly Coord[], specs: readonly ShipSpec[] = FLEET) =>
  findFleetPlacement(rocks, specs) !== null

const SHIP_ATTEMPTS = 500
const FLEET_ATTEMPTS = 50

/** Random legal fleet that avoids the rocks. Falls back to a searched layout if random tries fail. */
export function randomFleet(
  rng: Rng,
  specs: readonly ShipSpec[] = FLEET,
  rocks: readonly Coord[] = [],
): PlacedShip[] {
  for (let fleetAttempt = 0; fleetAttempt < FLEET_ATTEMPTS; fleetAttempt++) {
    const ships: PlacedShip[] = []
    for (const spec of specs) {
      for (let attempt = 0; attempt < SHIP_ATTEMPTS; attempt++) {
        const orientation: Orientation = rng.next() < 0.5 ? 'h' : 'v'
        const candidate: PlacedShip = {
          ...spec,
          orientation,
          origin: { r: rng.int(BOARD_SIZE), c: rng.int(BOARD_SIZE) },
        }
        if (!validatePlacement(ships, candidate, rocks)) {
          ships.push(candidate)
          break
        }
      }
    }
    if (ships.length === specs.length) return ships
  }
  const searched = findFleetPlacement(rocks, specs)
  if (!searched) throw new Error('The fleet cannot be placed around these rocks')
  return searched
}

export const isStruck = (board: Board, { r, c }: Coord): boolean => board.struck[r]?.[c] === true

export const isSunk = (board: Board, ship: PlacedShip): boolean =>
  cellsOf(ship).every((cell) => isStruck(board, cell))

export const allSunk = (board: Board): boolean =>
  board.ships.length > 0 && board.ships.every((s) => isSunk(board, s))

export function strike(board: Board, coords: readonly Coord[]): Board {
  const struck = board.struck.map((row) => [...row])
  for (const { r, c } of coords) {
    const row = struck[r]
    if (row) row[c] = true
  }
  return { ...board, struck }
}

export function fire(board: Board, coord: Coord): FireOutcome {
  if (!inBounds(coord)) return { ok: false, reason: 'out-of-bounds' }
  if (isStruck(board, coord)) return { ok: false, reason: 'repeat' }
  const next = strike(board, [coord])
  if (isRock(board.rocks, coord)) return { ok: true, board: next, result: 'rock' }
  const ship = shipAt(next, coord)
  if (!ship) return { ok: true, board: next, result: 'miss' }
  return { ok: true, board: next, result: isSunk(next, ship) ? 'sunk' : 'hit', ship }
}

/** What the opponent is allowed to see of a board. Rocks are always visible. */
export function viewOf(board: Board): BoardView {
  return board.struck.map((row, r) =>
    row.map((struck, c): CellView => {
      if (isRock(board.rocks, { r, c })) return 'rock'
      if (!struck) return 'unknown'
      const ship = shipAt(board, { r, c })
      if (!ship) return 'miss'
      return isSunk(board, ship) ? 'sunk' : 'hit'
    }),
  )
}
