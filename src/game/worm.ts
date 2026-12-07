import { cellsOf, isSunk, isStruck, shipAt, strike } from './board'
import type { Rng } from './rng'
import type { Board, Coord, PlacedShip } from './types'
import { BOARD_SIZE } from './types'

export const WORM_INTERVAL = 5
export const WORM_LENGTH = 3

export function pickWormLine(rng: Rng): Coord[] {
  const horizontal = rng.next() < 0.5
  const along = rng.int(BOARD_SIZE - WORM_LENGTH + 1)
  const across = rng.int(BOARD_SIZE)
  return Array.from({ length: WORM_LENGTH }, (_, i) =>
    horizontal ? { r: across, c: along + i } : { r: along + i, c: across },
  )
}

export type WormResult = {
  board: Board
  /** Ship cells newly damaged by the worm. */
  hits: { coord: Coord; ship: PlacedShip }[]
  /** Ships that were afloat before and are sunk after. */
  sunk: PlacedShip[]
}

/** Damages every unstruck ship cell in the line. Empty sand is left untouched. */
export function applyWorm(board: Board, line: readonly Coord[]): WormResult {
  const hits: WormResult['hits'] = []
  for (const coord of line) {
    const ship = shipAt(board, coord)
    if (ship && !isStruck(board, coord)) hits.push({ coord, ship })
  }
  const next = strike(
    board,
    hits.map((h) => h.coord),
  )
  const sunk = board.ships.filter((s) => !isSunk(board, s) && isSunk(next, s))
  return { board: next, hits, sunk }
}

export const wormTouches = (ship: PlacedShip, line: readonly Coord[]): boolean =>
  cellsOf(ship).some((a) => line.some((b) => a.r === b.r && a.c === b.c))
