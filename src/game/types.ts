export const BOARD_SIZE = 10

export type Coord = { readonly r: number; readonly c: number }
export type Orientation = 'h' | 'v'
export type Side = 'player' | 'ai'

export type ShipSpec = { readonly id: string; readonly name: string; readonly size: number }

export type PlacedShip = ShipSpec & {
  readonly origin: Coord
  readonly orientation: Orientation
}

export type Board = {
  readonly ships: readonly PlacedShip[]
  /** Boulder cells. Both boards in a match share the same layout, visible to both sides. */
  readonly rocks: readonly Coord[]
  /** struck[r][c] is true once the cell has been fired on (or a ship cell was swallowed). */
  readonly struck: readonly (readonly boolean[])[]
}

/** 'rock' is a boulder, shown whether or not it has been fired on. */
export type CellView = 'unknown' | 'miss' | 'hit' | 'sunk' | 'rock'
export type BoardView = readonly (readonly CellView[])[]

/** 'rock': the shot struck a boulder and was wasted. Counts as a miss in stats. */
export type ShotResult = 'miss' | 'hit' | 'sunk' | 'rock'
/**
 * 'power-locked': the team has no special charge. 'rock-blocked' / 'wreck-blocked': the Thumper's
 * area touches a rock / a sunken wreck while a centre clear of both exists.
 */
export type InvalidReason =
  | 'out-of-bounds'
  | 'repeat'
  | 'not-your-turn'
  | 'game-over'
  | 'power-locked'
  | 'wreck-blocked'
  | 'rock-blocked'
