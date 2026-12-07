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
  /** struck[r][c] is true once the cell has been fired on (or a ship cell was swallowed). */
  readonly struck: readonly (readonly boolean[])[]
}

export type CellView = 'unknown' | 'miss' | 'hit' | 'sunk'
export type BoardView = readonly (readonly CellView[])[]

export type ShotResult = 'miss' | 'hit' | 'sunk'
export type InvalidReason = 'out-of-bounds' | 'repeat' | 'not-your-turn' | 'game-over'
