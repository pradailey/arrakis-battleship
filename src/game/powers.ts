import { cellsOf, inBounds, isSunk } from './board'
import type { FactionId } from './faction'
import type { Board, Coord, Orientation, Side } from './types'
import { BOARD_SIZE } from './types'

/** Each faction's rechargeable special attack. */
export type PowerId = 'thumper' | 'lasgun'
/** Each faction's always-available weapon. */
export type NormalWeaponId = 'maula' | 'artillery'

/** A team earns one special charge on every this-many-th move it makes (7, 14, 21...). */
export const POWER_RECHARGE_MOVES = 7
/** The most special charges a team can store. A charge earned at the cap is lost. */
export const POWER_MAX_CHARGES = 2
export const THUMPER_RADIUS = 1
export const LASGUN_LENGTH = 9

export type WeaponInfo = {
  /** Button label, e.g. "Maula Pistol". */
  readonly name: string
  /** What one shot is called in the log, e.g. "Maula dart". */
  readonly shot: string
  /** Log verb for a shot landing, e.g. "strikes". */
  readonly verb: string
  /** One-line description for the weapon tooltip. */
  readonly summary: string
}

export const NORMAL_WEAPONS: Readonly<Record<NormalWeaponId, WeaponInfo>> = {
  maula: {
    name: 'Maula Pistol',
    shot: 'Maula dart',
    verb: 'strikes',
    summary: 'Regular shot: fires a spring-loaded dart at one square on the enemy board.',
  },
  artillery: {
    name: 'Harkonnen Artillery',
    shot: 'Artillery shell',
    verb: 'lands on',
    summary: 'Regular shot: fires a heavy shell at one square on the enemy board.',
  },
}

/** The normal weapons' area, in the tooltip's words. */
export const NORMAL_AREA = 'Single cell'

export type PowerInfo = {
  readonly id: PowerId
  readonly name: string
  /** Banner text for the cinematic beat. */
  readonly banner: string
  /** Plain-English subtitle under the banner for players new to Dune. */
  readonly bannerNote: string
  /** One-line rules summary for the weapon tooltip. */
  readonly summary: string
  /** The area it strikes, in the tooltip's words. */
  readonly area: string
}

const THUMPER_SIDE = 2 * THUMPER_RADIUS + 1

export const POWERS: Readonly<Record<PowerId, PowerInfo>> = {
  thumper: {
    id: 'thumper',
    name: 'Thumper Strike',
    banner: 'THUMPER STRIKE',
    bannerNote: 'Giant sandworm attack',
    summary: `Special attack: plants a ground-pounding stake to call a giant sandworm that hits every enemy ship in a ${THUMPER_SIDE}x${THUMPER_SIDE} square.`,
    area: `${THUMPER_SIDE}x${THUMPER_SIDE}, clipped at the board edge`,
  },
  lasgun: {
    id: 'lasgun',
    name: 'Lasgun Strike',
    banner: 'LASGUN STRIKE',
    bannerNote: 'Laser beam sweep',
    summary:
      'Special attack: fires a laser beam across one row or column, hitting every enemy ship in its path.',
    area: `${LASGUN_LENGTH}x1 row or column, kept on the board`,
  },
}

export const FACTION_POWER: Readonly<Record<FactionId, PowerId>> = {
  fremen: 'thumper',
  harkonnen: 'lasgun',
}

export const FACTION_WEAPON: Readonly<Record<FactionId, NormalWeaponId>> = {
  fremen: 'maula',
  harkonnen: 'artillery',
}

/** Where a special attack is aimed. `orientation` only matters for the lasgun ('h' = row). */
export type PowerTarget = { readonly coord: Coord; readonly orientation?: Orientation }

/** True if a team's `moves`-th move earns a charge (when that move is not itself a special). */
export const chargeEarned = (moves: number): boolean =>
  moves > 0 && moves % POWER_RECHARGE_MOVES === 0

/** Charges after earning one: capped at POWER_MAX_CHARGES. */
export const addCharge = (charges: number): number => Math.min(POWER_MAX_CHARGES, charges + 1)

/** Moves until a team that has made `moves` moves earns its next charge: 1 to POWER_RECHARGE_MOVES. */
export const movesUntilCharge = (moves: number): number =>
  POWER_RECHARGE_MOVES - (moves % POWER_RECHARGE_MOVES)

/** The empty special's tooltip line, e.g. "Available in 3 moves". */
export const lockTooltip = (movesLeft: number): string =>
  `Available in ${movesLeft} move${movesLeft === 1 ? '' : 's'}`

/** The charged special's tooltip line, e.g. "2 charges ready (max 2)". */
export const chargeTooltip = (charges: number): string =>
  `${charges} charge${charges === 1 ? '' : 's'} ready (max ${POWER_MAX_CHARGES})`

/** The 3x3 area centred on `center`, clipped at the board edge. Row-major order. */
export function thumperArea(center: Coord): Coord[] {
  const cells: Coord[] = []
  for (let dr = -THUMPER_RADIUS; dr <= THUMPER_RADIUS; dr++) {
    for (let dc = -THUMPER_RADIUS; dc <= THUMPER_RADIUS; dc++) {
      const cell = { r: center.r + dr, c: center.c + dc }
      if (inBounds(cell)) cells.push(cell)
    }
  }
  return cells
}

/**
 * The 9 cells of a row ('h') or column ('v') that contain `target`, centred on it where possible
 * and shifted to stay on the board, so the line is always exactly LASGUN_LENGTH long.
 */
export function lasgunLine(target: Coord, orientation: Orientation): Coord[] {
  const along = orientation === 'h' ? target.c : target.r
  const half = Math.floor(LASGUN_LENGTH / 2)
  const start = Math.min(Math.max(along - half, 0), BOARD_SIZE - LASGUN_LENGTH)
  return Array.from({ length: LASGUN_LENGTH }, (_, i) =>
    orientation === 'h' ? { r: target.r, c: start + i } : { r: start + i, c: target.c },
  )
}

/** Every cell a power aimed at `target` resolves on, in sweep order. */
export function powerArea(power: PowerId, target: PowerTarget): Coord[] {
  return power === 'thumper'
    ? thumperArea(target.coord)
    : lasgunLine(target.coord, target.orientation ?? 'h')
}

/** Log, preview and tooltip text for a Thumper aimed so its area touches a sunken wreck. */
export const WRECK_BLOCKED_TEXT = 'A sunken wreck blocks the worm'
/** Preview and tooltip text for a Thumper aimed so its area touches a rock. */
export const ROCK_BLOCKED_TEXT = 'Rock blocks the worm'

/** Why a Thumper may not be aimed somewhere: a rock or a sunken wreck in its area. */
export type ThumperBlock = 'rock' | 'wreck'

/** Cells of `board`'s sunk ships, as "r,c" keys. */
function wreckKeys(board: Board): Set<string> {
  const keys = new Set<string>()
  for (const ship of board.ships) {
    if (isSunk(board, ship)) for (const { r, c } of cellsOf(ship)) keys.add(`${r},${c}`)
  }
  return keys
}

const touches = (keys: ReadonlySet<string>, center: Coord): boolean =>
  thumperArea(center).some(({ r, c }) => keys.has(`${r},${c}`))

/**
 * What blocks a Thumper centred on `target` on the attacked `board`, or null if it may be aimed
 * there. Its 3x3 area may not include a rock or a cell of a ship already sunk (a rock is reported
 * first). When every centre on the board touches a rock or a wreck, any centre is allowed and the
 * strike skips those cells (rocks are never fired on, wrecks are already struck). The Lasgun is a
 * beam, not a worm, and is never blocked.
 */
export function thumperBlock(
  power: PowerId,
  board: Board,
  target: PowerTarget,
): ThumperBlock | null {
  if (power !== 'thumper') return null
  const rocks = new Set(board.rocks.map(({ r, c }) => `${r},${c}`))
  const wrecks = wreckKeys(board)
  const onRock = touches(rocks, target.coord)
  if (!onRock && !touches(wrecks, target.coord)) return null
  const blocked = new Set([...rocks, ...wrecks])
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!touches(blocked, { r, c })) return onRock ? 'rock' : 'wreck'
    }
  }
  return null
}

/** True if a Thumper may not be aimed at `target` on `board` (see thumperBlock). */
export const thumperBlocked = (power: PowerId, board: Board, target: PowerTarget): boolean =>
  thumperBlock(power, board, target) !== null

/** The preview text for a blocked Thumper target. */
export const thumperBlockText = (block: ThumperBlock): string =>
  block === 'rock' ? ROCK_BLOCKED_TEXT : WRECK_BLOCKED_TEXT

/** True if `target` is shaped right for `power`: on the board, with a valid lasgun orientation. */
export function validPowerTarget(power: PowerId, target: PowerTarget): boolean {
  if (!inBounds(target.coord)) return false
  if (power === 'lasgun') return target.orientation === 'h' || target.orientation === 'v'
  return (
    target.orientation === undefined || target.orientation === 'h' || target.orientation === 'v'
  )
}

/** One use of a team's special, kept in game state and the match record for stats and replay. */
export type PowerUsage = {
  readonly power: PowerId
  /** The team's move number (1-based) the special was used on. */
  readonly move: number
  readonly round: number
  readonly target: PowerTarget
  /** New hits on the enemy fleet. */
  readonly hits: number
}

/** Every use of each team's special, in order. */
export type PowerUsages = Readonly<Record<Side, readonly PowerUsage[]>>
/** Special charges each team has stored (0 to POWER_MAX_CHARGES). */
export type PowerCharges = Readonly<Record<Side, number>>

/** The tooltip lines for one weapon: name, one-line description, area and availability. */
export function weaponTipLines(
  faction: FactionId,
  slot: 'normal' | 'special',
  charges: number,
  movesLeft: number,
): { name: string; summary: string; area: string; status: string } {
  if (slot === 'normal') {
    const w = NORMAL_WEAPONS[FACTION_WEAPON[faction]]
    return { name: w.name, summary: w.summary, area: NORMAL_AREA, status: 'Always ready' }
  }
  const p = POWERS[FACTION_POWER[faction]]
  const status = charges > 0 ? chargeTooltip(charges) : lockTooltip(movesLeft)
  return { name: p.name, summary: p.summary, area: p.area, status }
}
