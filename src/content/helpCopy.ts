import { BOARD_SIZE, FLEET, HIT_TEXT, MISS_TEXT, SUNK_TEXT } from '../game'
import {
  LASGUN_LENGTH,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  THUMPER_RADIUS,
} from '../game/powers'
import { WORM_INTERVAL, WORM_LENGTH } from '../game/worm'
import {
  MAX_CONSECUTIVE_SKIPS,
  RECONNECT_GRACE_MS,
  ROOM_CODE_MAX_LENGTH,
  ROOM_CODE_MIN_LENGTH,
  TURN_TIMEOUT_MS,
} from '../shared/protocol'
import { BOULDER_RULES, HELP_PLACEMENT } from './placementCopy'

/**
 * The How to Play steps, in plain words. Every number comes from the gameplay constants, so the
 * help text cannot drift from the rules.
 */
export type HelpStepId =
  'faction' | 'place' | 'start' | 'fire' | 'sink' | 'worm' | 'special' | 'result' | 'friends'

export type HelpStep = {
  readonly id: HelpStepId
  readonly title: string
  readonly lines: readonly string[]
}

const THUMPER_SIDE = 2 * THUMPER_RADIUS + 1

/** Area sizes as "columns x rows", the same form the faction cards use. */
export const THUMPER_AREA = `${THUMPER_SIDE}x${THUMPER_SIDE}`
export const LASGUN_AREA = `${LASGUN_LENGTH}x1`
export const TURN_TIMEOUT_MINUTES = Math.round(TURN_TIMEOUT_MS / 60_000)
export const RECONNECT_GRACE_SECONDS = Math.round(RECONNECT_GRACE_MS / 1000)

const fleetList = (() => {
  const names = FLEET.map((s) => `${s.name} (${s.size})`)
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
})()

export const HELP_STEPS: readonly HelpStep[] = [
  {
    id: 'faction',
    title: 'Choose your faction',
    lines: [
      'Press Start Match.',
      'Pick the Fremen or House Harkonnen.',
      'The AI commands the other side.',
      'Each side has its own ships, colours and special weapon.',
    ],
  },
  {
    id: 'place',
    title: 'Place your ships',
    lines: [
      `Your board is ${BOARD_SIZE} by ${BOARD_SIZE} cells.`,
      `Your fleet: ${fleetList}.`,
      HELP_PLACEMENT[0],
      'Drag a placed ship to move it.',
      HELP_PLACEMENT[1],
      HELP_PLACEMENT[2],
      'Ships cannot sit on a boulder.',
      HELP_PLACEMENT[3],
    ],
  },
  {
    id: 'start',
    title: 'Press Start Battle',
    lines: [
      'Start Battle unlocks when every ship is on the board.',
      'The battle only begins when you press it.',
      'Your board shows your own fleet. The enemy board is hidden.',
    ],
  },
  {
    id: 'fire',
    title: 'Fire at the enemy board',
    lines: [
      'Click a cell on the enemy board to fire. On a touch screen, tap it.',
      'With a keyboard, use the arrow keys, then Enter or Space.',
      `A hit shows a red X: “${HIT_TEXT}”.`,
      `A miss shows a small ring: “${MISS_TEXT}”.`,
      'Then the enemy fires back at your board.',
    ],
  },
  {
    id: 'sink',
    title: 'Sink all enemy ships to win',
    lines: [
      'A ship sinks when every one of its cells is hit.',
      `Its wreck turns grey in the sand: “${SUNK_TEXT}”`,
      'Sink the whole enemy fleet to win.',
    ],
  },
  {
    id: 'worm',
    title: 'The sandworm',
    lines: [
      `Every ${WORM_INTERVAL} of your moves, a sandworm strikes the enemy board.`,
      'Shots and special attacks both count as moves.',
      `You get a one-move warning: the board shakes and ${WORM_LENGTH} cells pulse.`,
      `The worm swallows that line of ${WORM_LENGTH} cells. It hits any ship in the line.`,
      `It marks every empty cell in its path as a miss: “${MISS_TEXT}”.`,
      'Rocks and wrecks block the worm. Its line never covers a boulder or a wreck.',
      'The enemy’s worm strikes your board the same way.',
    ],
  },
  {
    id: 'special',
    title: 'Your special weapon',
    lines: [
      'Your weapon bar sits under your board.',
      'Press 1 or 2 to pick a weapon.',
      'Weapon 1 is your normal shot. It is always ready.',
      'Weapon 2 is your faction’s special attack. It needs a charge.',
      `You earn a charge every ${POWER_RECHARGE_MOVES} moves. You can store up to ${POWER_MAX_CHARGES}.`,
      'Firing a special uses one charge and takes your turn.',
      `Thumper Strike (Fremen) hits a ${THUMPER_AREA} area.`,
      'You cannot aim it where that area covers a boulder or a wreck.',
      `Lasgun Strike (Harkonnen) hits a ${LASGUN_AREA} line in a row or column. Press R or the Row/Column button to turn it.`,
      'The Lasgun passes over boulders.',
      'Specials never hurt your own fleet.',
    ],
  },
  {
    id: 'result',
    title: 'Winning and losing',
    lines: [
      'You win when every enemy ship is sunk.',
      'You lose when every one of your ships is sunk.',
      'If a worm takes the last ship of both fleets at once, it is a draw.',
      'Then press Play again or Main menu.',
    ],
  },
  {
    id: 'friends',
    title: 'Playing a friend',
    lines: [
      'Press Start Match, then Play a Friend.',
      `Create Match opens a private room with a ${ROOM_CODE_MIN_LENGTH}–${ROOM_CODE_MAX_LENGTH} character code and a share link.`,
      'Your friend opens the link, or picks Join Match and enters the code.',
      'The host picks a faction first. Both players place their fleets, and the server picks who fires first.',
      'The battle uses the same rules as playing the AI.',
      `An idle turn skips after ${TURN_TIMEOUT_MINUTES} minutes (${MAX_CONSECUTIVE_SKIPS} skips in a row forfeits), and you have ${RECONNECT_GRACE_SECONDS} seconds to reconnect if you drop.`,
    ],
  },
]

/** The boulder lines, shown under the firing step. */
export const HELP_BOULDERS = BOULDER_RULES

export type LegendId = 'hit' | 'miss' | 'sunk' | 'boulder' | 'worm'

export const LEGEND: readonly {
  readonly id: LegendId
  readonly label: string
  readonly text: string
}[] = [
  { id: 'hit', label: 'Hit', text: 'Your shot struck a ship.' },
  { id: 'miss', label: 'Miss', text: 'Only sand. Nothing there.' },
  { id: 'sunk', label: 'Sunk', text: 'Every cell of the ship is hit.' },
  { id: 'boulder', label: 'Boulder', text: 'Rock. A shot here is wasted.' },
  { id: 'worm', label: 'Worm warning', text: 'The worm strikes this line next move.' },
]

export const QUICK_TIPS: readonly string[] = [
  'After a hit, fire at the cells next to it.',
  'Aim at sand, not boulders. A boulder shot wastes your turn.',
  'Watch the worm count in the status line at the top.',
  'Save a charge for an open patch of unknown cells.',
  'Press Esc to stop aiming a special without using it.',
]

/** Alt text for each picture, keyed by the scene it shows. */
export const PICTURE_ALT = {
  faction:
    'The Fremen and House Harkonnen Sandcrawlers side by side, each in its own faction colours.',
  place:
    'Your board during placement: four ships placed, some across and some down, around the boulders, with one ship still to place.',
  start: 'Your board with the whole fleet placed and ready for battle.',
  fire: 'The enemy board with a red X hit, two ring misses and a wasted shot on a boulder.',
  sink: 'The enemy board with a sunk ship shown as grey wreck art, next to hits and misses.',
  worm: `The enemy board with worm sign: ${WORM_LENGTH} pulsing cells in a line, clear of the boulders.`,
  thumper: `A ${THUMPER_AREA} mini grid: the Thumper Strike area.`,
  lasgun: `A ${LASGUN_AREA} mini grid: the Lasgun Strike line.`,
  result: 'The enemy board with every ship sunk.',
  friends:
    'The Play a Friend lobby showing a room code, Copy Code and Copy Link buttons, and Waiting for opponent.',
} as const

export type PictureId = keyof typeof PICTURE_ALT
