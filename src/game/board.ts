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

export type PlacementError = 'out-of-bounds' | 'overlap'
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

export function emptyBoard(): Board {
  return {
    ships: [],
    struck: Array.from({ length: BOARD_SIZE }, () => Array<boolean>(BOARD_SIZE).fill(false)),
  }
}

export function shipAt(board: Board, coord: Coord): PlacedShip | undefined {
  return board.ships.find((s) => cellsOf(s).some((cell) => sameCoord(cell, coord)))
}

export function validatePlacement(
  ships: readonly PlacedShip[],
  candidate: PlacedShip,
): PlacementError | null {
  const cells = cellsOf(candidate)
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
  const error = validatePlacement(board.ships, candidate)
  if (error) return { ok: false, reason: error }
  const ships = [...board.ships.filter((s) => s.id !== candidate.id), candidate]
  return { ok: true, board: { ...board, ships } }
}

export function randomFleet(rng: Rng, specs: readonly ShipSpec[] = FLEET): PlacedShip[] {
  const ships: PlacedShip[] = []
  for (const spec of specs) {
    for (let attempt = 0; ; attempt++) {
      if (attempt > 10_000) throw new Error(`Could not place ${spec.id}`)
      const orientation: Orientation = rng.next() < 0.5 ? 'h' : 'v'
      const candidate: PlacedShip = {
        ...spec,
        orientation,
        origin: { r: rng.int(BOARD_SIZE), c: rng.int(BOARD_SIZE) },
      }
      if (!validatePlacement(ships, candidate)) {
        ships.push(candidate)
        break
      }
    }
  }
  return ships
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
  const ship = shipAt(next, coord)
  if (!ship) return { ok: true, board: next, result: 'miss' }
  return { ok: true, board: next, result: isSunk(next, ship) ? 'sunk' : 'hit', ship }
}

/** What the opponent is allowed to see of a board. */
export function viewOf(board: Board): BoardView {
  return board.struck.map((row, r) =>
    row.map((struck, c): CellView => {
      if (!struck) return 'unknown'
      const ship = shipAt(board, { r, c })
      if (!ship) return 'miss'
      return isSunk(board, ship) ? 'sunk' : 'hit'
    }),
  )
}
