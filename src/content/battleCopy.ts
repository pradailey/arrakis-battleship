import type { PowerId } from '../game/powers'
import {
  LASGUN_LENGTH,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  POWERS,
  ROCK_BLOCKED_TEXT,
  WRECK_BLOCKED_TEXT,
} from '../game/powers'

/**
 * Weapon-bar wording shared by the How to Play modal, the placement guide and the README,
 * so every surface states the same charge rule.
 */
export const WEAPON_RULES = [
  'Your weapon bar sits under your board. The normal weapon (key 1) is always ready and is selected at the start of every turn. The Fremen fire the Maula Pistol, House Harkonnen the Harkonnen Artillery.',
  `Your faction's special attack (key 2) earns one charge on every ${POWER_RECHARGE_MOVES}th move you make (moves ${POWER_RECHARGE_MOVES}, ${2 * POWER_RECHARGE_MOVES}, ${3 * POWER_RECHARGE_MOVES} and so on). Shots and special attacks both count as moves, but the move that fires a special never earns a charge. You can store up to ${POWER_MAX_CHARGES} charges; the button shows how many you hold and glows softly while one is ready.`,
  'Firing a special spends one charge and takes your turn. With no charge it is greyed out and its tooltip counts the moves to the next one. Picking a weapon is free: press Esc or pick the normal weapon again to stop aiming without using it.',
  `Thumper Strike (Fremen): a thumper is planted and a worm erupts over the 3×3 area around it on the enemy board, cut off at the edge. It hits every enemy ship there and marks the empty sand as a miss. The worm will not rise over a boulder or a sunken ship: if the area touches one you see “${ROCK_BLOCKED_TEXT}” or “${WRECK_BLOCKED_TEXT}”, unless every spot does, when the strike simply skips those cells.`,
  `Lasgun Strike (House Harkonnen): a beam sweeps ${LASGUN_LENGTH} cells of a row or column through your target. Press R or the Row/Column button to switch. It passes over boulders.`,
  'Neither special ever damages your own fleet. Aim with the mouse or the arrow keys, then click or press Enter. On a touch screen, tap to aim, then tap Confirm. Cells already fired at are not hit again.',
  `The AI earns and stores charges for its own faction's special under the same rules.`,
] as const

/** One-line battle tip for the placement guide. */
export const BATTLE_TIP = `In battle, the weapon bar under your board holds your normal weapon and your faction's special attack, which earns a charge every ${POWER_RECHARGE_MOVES} moves.`

/**
 * Battle-log line for a worm strike: the line it swept (`row 4`, `column B`), the board, and the
 * ship cells it hit and empty sand it marked. Cells fired on before are not counted.
 */
export const wormSweepLine = (line: string, dunes: string, hits: number, empty: number): string =>
  `The worm sweeps ${line} on ${dunes}: ${hits} hit${hits === 1 ? '' : 's'}, ${empty} empty.`

/** Battle-log lines for a worm strike that cannot find a line clear of rocks and wrecks. */
export const WORM_NOTHING_TO_TAKE = 'The worm finds nothing to take'

/** No line on the board is clear of rocks and wrecks, so the strike is skipped. */
export const wormSkipLine = (dunes: string): string => `${WORM_NOTHING_TO_TAKE} on ${dunes}.`

/** A ship sank on the warned line before the strike and no other line is clear. */
export const wormCancelLine = (dunes: string, line: string): string =>
  `A wreck now lies under the worm sign near ${line} on ${dunes}. ${WORM_NOTHING_TO_TAKE}, and it sinks back into the sand.`

/** A ship sank on the warned line before the strike, so the worm turns to a clear line. */
export const wormTurnLine = (warnedLine: string, line: string): string =>
  `A wreck now lies under the worm sign near ${warnedLine}, so the worm turns away and rises near ${line}.`

export const SPECIAL_READY_HEADING = 'SPECIAL WEAPON READY'
export const SPECIAL_FULL_HEADING = 'CHARGES FULL'

/** Banner copy and ARIA live announcement when the local player earns a special weapon charge. */
export function specialReadyCopy(
  power: PowerId,
  charges: number,
  full: boolean,
): { heading: string; detail: string; announcement: string } {
  const name = POWERS[power].name
  const count = `${charges}/${POWER_MAX_CHARGES} charges`
  const heading = full ? SPECIAL_FULL_HEADING : SPECIAL_READY_HEADING
  const detail = `${name} · ${count}`
  const announcement = full
    ? `${name} charges full (${count}).`
    : `Special weapon ready: ${name} (${count}).`
  return { heading, detail, announcement }
}
