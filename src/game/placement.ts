import type { PlacementError } from './board'
import { cellsOf, inBounds, randomFleet, validatePlacement } from './board'
import { FLEET } from './fleet'
import { fleetClearOfRocks } from './rocks'
import type { Rng } from './rng'
import type { Coord, Orientation, PlacedShip, ShipSpec } from './types'
import { BOARD_SIZE } from './types'

export type PlacementState = {
  readonly ships: readonly PlacedShip[]
  readonly selectedId: string | null
  readonly orientation: Orientation
  readonly rocks: readonly Coord[]
}

export type PlacementPreview = {
  readonly candidate: PlacedShip
  readonly cells: readonly Coord[]
  readonly inBoundsCells: readonly Coord[]
  readonly error: PlacementError | null
}

export type PlaceShipResult =
  | {
      readonly ok: true
      readonly state: PlacementState
      readonly ship: PlacedShip
      readonly moved: boolean
    }
  | {
      readonly ok: false
      readonly error: PlacementError | 'no-selection'
      readonly ship?: PlacedShip
    }

export type RotateShipResult =
  | {
      readonly ok: true
      readonly state: PlacementState
      readonly ship: PlacedShip
      readonly clamped: boolean
    }
  | {
      readonly ok: false
      readonly error: PlacementError | 'not-placed'
      readonly ship?: PlacedShip
    }

export type RotateSelectedResult =
  | RotateShipResult
  | { readonly ok: false; readonly error: 'no-selection' }
  | {
      readonly ok: true
      readonly state: PlacementState
      readonly toggledOrientation: Orientation
    }

export const PLACEMENT_ERROR_TEXT: Readonly<Record<PlacementError, string>> = {
  'out-of-bounds': 'That runs off the edge of the dunes.',
  rock: 'A boulder blocks that spot.',
  overlap: 'That overlaps another ship.',
}

export function firstUnplacedId(
  ships: readonly PlacedShip[],
  specs: readonly ShipSpec[] = FLEET,
): string | null {
  return specs.find((spec) => !ships.some((ship) => ship.id === spec.id))?.id ?? null
}

export function isFleetComplete(
  ships: readonly PlacedShip[],
  specs: readonly ShipSpec[] = FLEET,
): boolean {
  return specs.every((spec) => ships.some((ship) => ship.id === spec.id))
}

export function createPlacementState(
  rocks: readonly Coord[],
  initialShips: readonly PlacedShip[] = [],
  specs: readonly ShipSpec[] = FLEET,
): PlacementState {
  const kept = initialShips.filter((ship) => fleetClearOfRocks([ship], rocks))
  return {
    ships: kept,
    selectedId: firstUnplacedId(kept, specs),
    orientation: 'h',
    rocks: [...rocks],
  }
}

export function clampOriginForOrientation(
  origin: Coord,
  size: number,
  orientation: Orientation,
): Coord {
  const maxR = orientation === 'v' ? Math.max(0, BOARD_SIZE - size) : BOARD_SIZE - 1
  const maxC = orientation === 'h' ? Math.max(0, BOARD_SIZE - size) : BOARD_SIZE - 1
  return {
    r: Math.min(maxR, Math.max(0, origin.r)),
    c: Math.min(maxC, Math.max(0, origin.c)),
  }
}

export function dragOriginFromCell(
  cell: Coord,
  grabOffset: number,
  orientation: Orientation,
): Coord {
  const offset = Math.max(0, Math.floor(grabOffset))
  return orientation === 'h' ? { r: cell.r, c: cell.c - offset } : { r: cell.r - offset, c: cell.c }
}

export function selectShip(
  state: PlacementState,
  shipId: string | null,
  specs: readonly ShipSpec[] = FLEET,
): PlacementState {
  if (shipId === null) return { ...state, selectedId: null }
  if (!specs.some((spec) => spec.id === shipId)) return state
  const existing = state.ships.find((ship) => ship.id === shipId)
  return {
    ...state,
    selectedId: shipId,
    orientation: existing ? existing.orientation : state.orientation,
  }
}

export function previewPlacement(
  state: PlacementState,
  origin: Coord,
  options?: { readonly shipId?: string | null; readonly orientation?: Orientation },
  specs: readonly ShipSpec[] = FLEET,
): PlacementPreview | null {
  const shipId = options?.shipId !== undefined ? options.shipId : state.selectedId
  if (!shipId) return null
  const spec = specs.find((s) => s.id === shipId)
  if (!spec) return null
  const orientation = options?.orientation ?? state.orientation
  const candidate: PlacedShip = { ...spec, origin, orientation }
  const cells = cellsOf(candidate)
  const inBoundsCells = cells.filter(inBounds)
  const error = validatePlacement(state.ships, candidate, state.rocks)
  return { candidate, cells, inBoundsCells, error }
}

export function placeSelectedShip(
  state: PlacementState,
  origin: Coord,
  options?: { readonly shipId?: string; readonly orientation?: Orientation },
  specs: readonly ShipSpec[] = FLEET,
): PlaceShipResult {
  const shipId = options?.shipId ?? state.selectedId
  if (!shipId) return { ok: false, error: 'no-selection' }
  const spec = specs.find((s) => s.id === shipId)
  if (!spec) return { ok: false, error: 'no-selection' }

  const orientation = options?.orientation ?? state.orientation
  const candidate: PlacedShip = { ...spec, origin, orientation }
  const error = validatePlacement(state.ships, candidate, state.rocks)
  if (error) return { ok: false, error, ship: candidate }

  const moved = state.ships.some((s) => s.id === candidate.id)
  const nextShips = [...state.ships.filter((s) => s.id !== candidate.id), candidate]
  const nextSelected = moved ? candidate.id : firstUnplacedId(nextShips, specs)

  return {
    ok: true,
    state: {
      ...state,
      ships: nextShips,
      selectedId: nextSelected,
      orientation,
    },
    ship: candidate,
    moved,
  }
}

export function movePlacedShip(
  state: PlacementState,
  shipId: string,
  origin: Coord,
  specs: readonly ShipSpec[] = FLEET,
): PlaceShipResult {
  const existing = state.ships.find((s) => s.id === shipId)
  if (!existing) return { ok: false, error: 'no-selection' }
  return placeSelectedShip(
    state,
    origin,
    { shipId: existing.id, orientation: existing.orientation },
    specs,
  )
}

export function rotatePlacedShip(state: PlacementState, shipId: string): RotateShipResult {
  const existing = state.ships.find((s) => s.id === shipId)
  if (!existing) return { ok: false, error: 'not-placed' }

  const nextOrientation: Orientation = existing.orientation === 'h' ? 'v' : 'h'
  const rotated: PlacedShip = { ...existing, orientation: nextOrientation }
  const error = validatePlacement(state.ships, rotated, state.rocks)
  if (!error) {
    return {
      ok: true,
      state: {
        ...state,
        ships: state.ships.map((s) => (s.id === shipId ? rotated : s)),
        selectedId: shipId,
        orientation: nextOrientation,
      },
      ship: rotated,
      clamped: false,
    }
  }

  if (error === 'out-of-bounds') {
    const clampedOrigin = clampOriginForOrientation(existing.origin, existing.size, nextOrientation)
    const clampedShip: PlacedShip = {
      ...existing,
      origin: clampedOrigin,
      orientation: nextOrientation,
    }
    const clampedError = validatePlacement(state.ships, clampedShip, state.rocks)
    if (!clampedError) {
      return {
        ok: true,
        state: {
          ...state,
          ships: state.ships.map((s) => (s.id === shipId ? clampedShip : s)),
          selectedId: shipId,
          orientation: nextOrientation,
        },
        ship: clampedShip,
        clamped: true,
      }
    }
    return { ok: false, error: clampedError, ship: clampedShip }
  }

  return { ok: false, error, ship: rotated }
}

export function rotateSelected(state: PlacementState): RotateSelectedResult {
  if (state.selectedId && state.ships.some((s) => s.id === state.selectedId)) {
    return rotatePlacedShip(state, state.selectedId)
  }
  if (state.selectedId === null) return { ok: false, error: 'no-selection' }
  const nextOrientation: Orientation = state.orientation === 'h' ? 'v' : 'h'
  return {
    ok: true,
    state: { ...state, orientation: nextOrientation },
    toggledOrientation: nextOrientation,
  }
}

export function clearFleet(
  state: PlacementState,
  specs: readonly ShipSpec[] = FLEET,
): PlacementState {
  return {
    ...state,
    ships: [],
    selectedId: specs[0]?.id ?? null,
  }
}

export function applyFleet(
  state: PlacementState,
  ships: readonly PlacedShip[],
  specs: readonly ShipSpec[] = FLEET,
): PlacementState {
  return {
    ...state,
    ships: [...ships],
    selectedId: firstUnplacedId(ships, specs),
  }
}

const SHUFFLE_ATTEMPTS = 20

const layoutKey = (ships: readonly PlacedShip[]): string =>
  ships
    .map((s) => `${s.id}:${s.origin.r},${s.origin.c},${s.orientation}`)
    .sort()
    .join('|')

/**
 * Re-places the whole fleet at random, avoiding the state's rocks. Any ships already
 * placed are discarded. The new layout differs from the current one whenever another
 * legal layout exists.
 */
export function shuffleFleet(
  state: PlacementState,
  rng: Rng,
  specs: readonly ShipSpec[] = FLEET,
): PlacementState {
  const current = layoutKey(state.ships)
  let ships = randomFleet(rng, specs, state.rocks)
  for (let i = 1; i < SHUFFLE_ATTEMPTS && layoutKey(ships) === current; i++) {
    ships = randomFleet(rng, specs, state.rocks)
  }
  return applyFleet(state, ships, specs)
}
