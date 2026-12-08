import { inBounds } from './board'
import type { FactionId } from './faction'
import type { Coord, Orientation, Side } from './types'
import { BOARD_SIZE } from './types'

/** Each faction's one-time special attack. */
export type PowerId = 'thumper' | 'lasgun'
/** Each faction's always-available weapon. */
export type NormalWeaponId = 'maula' | 'artillery'

/** A team's special unlocks once it has made this many moves (first usable on the next one). */
export const POWER_UNLOCK_MOVES = 10
export const THUMPER_RADIUS = 1
export const LASGUN_LENGTH = 9

export type WeaponInfo = {
  /** Button label, e.g. "Maula Pistol". */
  readonly name: string
  /** What one shot is called in the log, e.g. "Maula dart". */
  readonly shot: string
  /** Log verb for a shot landing, e.g. "strikes". */
  readonly verb: string
}

export const NORMAL_WEAPONS: Readonly<Record<NormalWeaponId, WeaponInfo>> = {
  maula: { name: 'Maula Pistol', shot: 'Maula dart', verb: 'strikes' },
  artillery: { name: 'Harkonnen Artillery', shot: 'Artillery shell', verb: 'lands on' },
}

export type PowerInfo = {
  readonly id: PowerId
  readonly name: string
  /** Banner text for the cinematic beat. */
  readonly banner: string
  /** One-line rules summary for the weapon bar and How to Play. */
  readonly summary: string
}

export const POWERS: Readonly<Record<PowerId, PowerInfo>> = {
  thumper: {
    id: 'thumper',
    name: 'Thumper Strike',
    banner: 'THUMPER STRIKE',
    summary:
      'A worm erupts over a 3x3 area. It hits every ship there, on both boards, including yours.',
  },
  lasgun: {
    id: 'lasgun',
    name: 'Lasgun Strike',
    banner: 'LASGUN STRIKE',
    summary:
      'A beam sweeps 9 cells of one row or column. It passes over boulders and only hits the enemy.',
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

/** Moves left before a team that has made `moves` moves can use its special (never below 0). */
export const movesUntilPower = (moves: number): number => Math.max(0, POWER_UNLOCK_MOVES - moves)

/** The locked special's tooltip. */
export const lockTooltip = (movesLeft: number): string =>
  `Available in ${movesLeft} move${movesLeft === 1 ? '' : 's'}`

/** True if a team that has made `moves` moves may use its special on its next move. */
export const powerUnlocked = (moves: number): boolean => moves >= POWER_UNLOCK_MOVES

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

/** True if the power also damages the attacker's own fleet (the same cells on its own board). */
export const hitsOwnFleet = (power: PowerId): boolean => power === 'thumper'

/** True if `target` is shaped right for `power`: on the board, with a valid lasgun orientation. */
export function validPowerTarget(power: PowerId, target: PowerTarget): boolean {
  if (!inBounds(target.coord)) return false
  if (power === 'lasgun') return target.orientation === 'h' || target.orientation === 'v'
  return (
    target.orientation === undefined || target.orientation === 'h' || target.orientation === 'v'
  )
}

/** What a team's special did, kept in game state and the match record for stats and replay. */
export type PowerUsage = {
  readonly power: PowerId
  /** The team's move number (1-based) the special was used on. */
  readonly move: number
  readonly round: number
  readonly target: PowerTarget
  /** New hits on the enemy fleet. */
  readonly hits: number
  /** Hits on the user's own fleet (thumper only). */
  readonly friendlyHits: number
}

export type PowerUsages = Readonly<Record<Side, PowerUsage | null>>
