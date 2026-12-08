import { cellsOf, isSunk, sameCoord } from './board'
import type { ShotQueueItem, ShotQueueState } from './shotQueue'
import type { Board, Coord, PlacedShip, Side } from './types'

/**
 * Pause after the last queued animation before the end screen, so the final wreck's 600 ms
 * settle-into-sand transition (SunkReveal.css) can play out.
 */
export const END_HOLD_MS = 500
export const REDUCED_END_HOLD_MS = 150

export const endHoldMs = (reducedMotion: boolean): number =>
  reducedMotion ? REDUCED_END_HOLD_MS : END_HOLD_MS

const touches = (cells: readonly Coord[], coords: readonly Coord[]) =>
  cells.some((a) => coords.some((b) => sameCoord(a, b)))

/** True while `item` still has to animate damage onto one of `cells` on the `side` board. */
function itemTouches(item: ShotQueueItem, side: Side, cells: readonly Coord[]): boolean {
  switch (item.kind) {
    case 'shot':
      return item.target === side && touches(cells, [item.coord])
    case 'worm-strike':
      return touches(cells, item.line)
    case 'worm-warning':
    case 'game-over':
      return false
  }
}

/**
 * True once no queued or playing animation (shot flight, shot impact or worm strike) still has to
 * land on this ship. The sunk reveal waits for this, so it always plays after the impact.
 */
export function isShipSettled(queue: ShotQueueState, side: Side, ship: PlacedShip): boolean {
  const cells = cellsOf(ship)
  const items = queue.active ? [queue.active, ...queue.pending] : queue.pending
  return !items.some((item) => itemTouches(item, side, cells))
}

/** Ships on `board` that are sunk and whose last hit has finished animating. */
export function revealedSunkShips(
  board: Board,
  side: Side,
  queue: ShotQueueState,
): readonly PlacedShip[] {
  return board.ships.filter((ship) => isSunk(board, ship) && isShipSettled(queue, side, ship))
}
