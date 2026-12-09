import { validatePlacement } from '../../src/game/board'
import { FLEET } from '../../src/game/fleet'
import type { Coord, PlacedShip } from '../../src/game/types'
import type { ProtocolPlacedShip } from '../../src/shared/protocol'

export type FleetError = 'wrong-ships' | 'out-of-bounds' | 'overlap' | 'rock'

export type FleetCheck = { ok: true; ships: PlacedShip[] } | { ok: false; reason: FleetError }

export const FLEET_ERROR_TEXT: Readonly<Record<FleetError, string>> = {
  'wrong-ships': 'The fleet must be exactly one of each required ship',
  'out-of-bounds': 'A ship runs off the board',
  overlap: 'Two ships overlap',
  rock: 'A ship sits on a boulder',
}

/**
 * Checks a submitted fleet against the standard fleet (each ship exactly once, with its own name
 * and size) and the board rules shared with single-player placement (in bounds, no overlap, no
 * boulder). Returns clean copies so no client-sent extra data is ever stored.
 */
export function validateFleet(
  ships: readonly ProtocolPlacedShip[],
  rocks: readonly Coord[],
): FleetCheck {
  if (ships.length !== FLEET.length) return { ok: false, reason: 'wrong-ships' }
  const seen = new Set<string>()
  const accepted: PlacedShip[] = []
  for (const ship of ships) {
    const spec = FLEET.find((s) => s.id === ship.id)
    if (!spec || seen.has(ship.id) || spec.name !== ship.name || spec.size !== ship.size) {
      return { ok: false, reason: 'wrong-ships' }
    }
    seen.add(ship.id)
    const candidate: PlacedShip = {
      id: spec.id,
      name: spec.name,
      size: spec.size,
      origin: { r: ship.origin.r, c: ship.origin.c },
      orientation: ship.orientation,
    }
    const error = validatePlacement(accepted, candidate, rocks)
    if (error) return { ok: false, reason: error }
    accepted.push(candidate)
  }
  return { ok: true, ships: accepted }
}
