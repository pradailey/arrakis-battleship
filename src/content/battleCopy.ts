import { LASGUN_LENGTH, POWER_UNLOCK_MOVES } from '../game/powers'

/**
 * Weapon-bar wording shared by the How to Play modal, the placement guide and the README,
 * so every surface states the same unlock rule.
 */
export const WEAPON_RULES = [
  'Your weapon bar sits under your board. The normal weapon (key 1) is always ready and is selected at the start of every turn. The Fremen fire the Maula Pistol, House Harkonnen the Harkonnen Artillery.',
  `Your faction's special attack (key 2) unlocks after your ${POWER_UNLOCK_MOVES}th move, so you can first use it on move ${POWER_UNLOCK_MOVES + 1}. Until then it is greyed out and its tooltip counts the moves left. Shots and special attacks both count as moves.`,
  'Each special attack works once per match and takes your turn. Picking a weapon is free: press Esc or pick the normal weapon again to stop aiming without using it.',
  'Thumper Strike (Fremen): a thumper is planted and a worm erupts over the 3×3 area around it. It hits every ship there, yours included, and leaves boulders alone.',
  `Lasgun Strike (House Harkonnen): a beam sweeps ${LASGUN_LENGTH} cells of a row or column through your target. Press R or the Row/Column button to switch. It passes over boulders and only hits the enemy.`,
  'Aim with the mouse or the arrow keys, then click or press Enter. On a touch screen, tap to aim, then tap Confirm. Cells already fired at are not hit again.',
  'The AI gets its own faction’s special attack after its 10th move, under the same rules.',
] as const

/** One-line battle tip for the placement guide. */
export const BATTLE_TIP = `In battle, the weapon bar under your board holds your normal weapon and your faction's special attack, which unlocks after your ${POWER_UNLOCK_MOVES}th move.`

/** Battle-log lines for a worm strike that cannot cross a wreck. */
export const WORM_NOTHING_TO_TAKE = 'The worm finds nothing to take'

/** No line on the board is clear of wrecks, so the strike is skipped. */
export const wormSkipLine = (dunes: string): string => `${WORM_NOTHING_TO_TAKE} on ${dunes}.`

/** A ship sank on the warned line before the strike and no other line is clear. */
export const wormCancelLine = (dunes: string, row: number): string =>
  `A wreck now lies under the worm sign near row ${row} on ${dunes}. ${WORM_NOTHING_TO_TAKE}, and it sinks back into the sand.`

/** A ship sank on the warned line before the strike, so the worm turns to a clear line. */
export const wormTurnLine = (warnedRow: number, row: number): string =>
  `A wreck now lies under the worm sign near row ${warnedRow}, so the worm turns away and rises near row ${row}.`
