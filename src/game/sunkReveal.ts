import { cellsOf, isSunk, sameCoord } from './board'
import type { GameEvent } from './game'
import type { ShotQueueState } from './shotQueue'
import type { Board, PlacedShip, Side } from './types'

/**
 * Pause after the last queued animation before the end screen, so the final wreck's 600 ms
 * settle-into-sand transition (SunkReveal.css) can play out.
 */
export const END_HOLD_MS = 500
export const REDUCED_END_HOLD_MS = 150

export const endHoldMs = (reducedMotion: boolean): number =>
  reducedMotion ? REDUCED_END_HOLD_MS : END_HOLD_MS

/**
 * Game events whose animation has not finished yet. Every event is queued in order, so the active
 * item plus the pending ones are always the tail of the event log. A shot in its impact phase
 * still counts: the reveal waits until the sink explosion is over. A sinking shot, worm strike or
 * special attack in its `'sinking'` phase, and a worm strike that sank nothing once it submerges,
 * no longer count, so the wreck is revealed as the sinking sound starts.
 */
export function unplayedEvents(
  events: readonly GameEvent[],
  queue: ShotQueueState,
): readonly GameEvent[] {
  const { active } = queue
  const playing =
    active !== null &&
    active.kind !== 'special-ready' &&
    !(active.kind === 'shot' && active.phase === 'sinking') &&
    !(
      active.kind === 'worm-strike' &&
      (active.phase === 'sinking' || (active.phase === 'submerge' && !active.sinks))
    ) &&
    !(active.kind === 'power' && active.phase === 'sinking')
  const pendingEvents = queue.pending.filter((item) => item.kind !== 'special-ready').length
  const count = (playing ? 1 : 0) + pendingEvents
  return count === 0 ? [] : events.slice(-count)
}

/**
 * Events the battle log and status line may show: everything before the first event still
 * animating. A shot is logged once it lands (a sinking shot only as its wreck is revealed), and a
 * worm strike or special once it has swept its cells, so the text never spoils an animation.
 */
export function loggedEvents(
  events: readonly GameEvent[],
  queue: ShotQueueState,
): readonly GameEvent[] {
  return events.slice(0, events.length - unplayedEvents(events, queue).length)
}

/** True if `event` still has to land damage on `ship` on the `side` board. */
function damagesShip(event: GameEvent, side: Side, ship: PlacedShip): boolean {
  switch (event.type) {
    case 'shot':
      return event.by !== side && cellsOf(ship).some((cell) => sameCoord(cell, event.coord))
    case 'worm-strike':
      return event.hits.some((hit) => hit.side === side && hit.ship.id === ship.id)
    case 'power':
      return event.by !== side && event.shots.some((shot) => shot.ship?.id === ship.id)
    case 'worm-warning':
    case 'worm-skip':
    case 'game-over':
      return false
  }
}

/**
 * True once no unplayed shot or worm strike still damages this ship, so its sunk reveal always
 * plays after the impact. A later worm passing over an old wreck does no damage and is ignored.
 */
export function isShipSettled(
  unplayed: readonly GameEvent[],
  side: Side,
  ship: PlacedShip,
): boolean {
  return !unplayed.some((event) => damagesShip(event, side, ship))
}

/** Ships on `board` that are sunk and whose last hit has finished animating. */
export function revealedSunkShips(
  board: Board,
  side: Side,
  unplayed: readonly GameEvent[],
): readonly PlacedShip[] {
  return board.ships.filter((ship) => isSunk(board, ship) && isShipSettled(unplayed, side, ship))
}
