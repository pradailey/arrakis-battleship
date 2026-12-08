import { FLEET } from './fleet'
import type { PlacedShip, ShipSpec } from './types'

/** Number of fleet ships that still have to be placed before the battle can start. */
export function shipsRemaining(
  ships: readonly PlacedShip[],
  specs: readonly ShipSpec[] = FLEET,
): number {
  return specs.filter((spec) => !ships.some((ship) => ship.id === spec.id)).length
}

/** The match may start once, and only when every ship is on the board. */
export function canStartBattle(
  ships: readonly PlacedShip[],
  alreadyStarted: boolean,
  specs: readonly ShipSpec[] = FLEET,
): boolean {
  return !alreadyStarted && shipsRemaining(ships, specs) === 0
}

/** Text shown under the Start Battle button. */
export function startBattleHint(remaining: number, starting = false): string {
  if (starting) return 'Fleet locked. Starting the battle…'
  if (remaining <= 0) return 'Fleet ready. Start the battle when you are.'
  return `${remaining} ${remaining === 1 ? 'ship' : 'ships'} left to place.`
}
