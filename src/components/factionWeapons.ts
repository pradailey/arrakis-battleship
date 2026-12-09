import type { FactionId } from '../game/faction'
import type { Coord } from '../game/types'
import { BOARD_SIZE } from '../game/types'
import type { NormalWeaponId, PowerId } from '../game/powers'
import {
  FACTION_POWER,
  FACTION_WEAPON,
  NORMAL_AREA,
  NORMAL_WEAPONS,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  POWERS,
  powerArea,
} from '../game/powers'

export type WeaponSlot = 'normal' | 'special'

/** The strike area as a small grid: `filled` holds "r,c" keys inside a rows x cols box. */
export type AreaDiagram = {
  readonly rows: number
  readonly cols: number
  readonly filled: ReadonlySet<string>
  /** The struck shape, e.g. "3x3" or "9x1" (columns x rows). */
  readonly shape: string
}

export type FactionWeaponCard = {
  readonly slot: WeaponSlot
  readonly id: NormalWeaponId | PowerId
  /** "Normal weapon" or "Special weapon". */
  readonly kind: string
  readonly name: string
  readonly summary: string
  /** Area line, e.g. "3x3, damages the enemy only". */
  readonly area: string
  /** Availability note, e.g. "Earn a charge every 7 moves. Store up to 2." */
  readonly note: string
  readonly diagram: AreaDiagram
}

export const ALWAYS_AVAILABLE = 'Always available'
export const ENEMY_ONLY = 'damages the enemy only'

/** Cells each slot strikes when aimed at the middle of the board, straight from the rules. */
const CENTER: Coord = { r: Math.floor(BOARD_SIZE / 2), c: Math.floor(BOARD_SIZE / 2) }

/** Fits `cells` in their bounding box with a one-cell empty margin around it. */
export function areaDiagram(cells: readonly Coord[]): AreaDiagram {
  const rs = cells.map((p) => p.r)
  const cs = cells.map((p) => p.c)
  const top = Math.min(...rs)
  const left = Math.min(...cs)
  const height = Math.max(...rs) - top + 1
  const width = Math.max(...cs) - left + 1
  const filled = new Set(cells.map(({ r, c }) => `${r - top + 1},${c - left + 1}`))
  return { rows: height + 2, cols: width + 2, filled, shape: `${width}x${height}` }
}

export const chargeNote = (): string =>
  `Earn a charge every ${POWER_RECHARGE_MOVES} moves. Store up to ${POWER_MAX_CHARGES}.`

/** The normal and special weapon a faction brings, as shown on its faction card. */
export function factionWeaponCards(faction: FactionId): readonly FactionWeaponCard[] {
  const weaponId = FACTION_WEAPON[faction]
  const weapon = NORMAL_WEAPONS[weaponId]
  const power = POWERS[FACTION_POWER[faction]]
  const special = areaDiagram(powerArea(power.id, { coord: CENTER, orientation: 'h' }))
  const thin = Math.min(special.rows, special.cols) - 2
  const isLine = thin === 1 && special.filled.size > 1
  return [
    {
      slot: 'normal',
      id: weaponId,
      kind: 'Normal weapon',
      name: weapon.name,
      summary: weapon.summary,
      area: NORMAL_AREA,
      note: ALWAYS_AVAILABLE,
      diagram: areaDiagram([CENTER]),
    },
    {
      slot: 'special',
      id: power.id,
      kind: 'Special weapon',
      name: power.name,
      summary: power.summary,
      area: `${special.shape}${isLine ? ' line' : ''}, ${ENEMY_ONLY}`,
      note: chargeNote(),
      diagram: special,
    },
  ]
}
