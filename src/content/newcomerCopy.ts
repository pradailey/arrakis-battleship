import { BOARD_SIZE, FLEET, MAX_CLUSTER, ROCK_COUNT } from '../game'
import {
  LASGUN_LENGTH,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  THUMPER_RADIUS,
} from '../game/powers'
import { WORM_INTERVAL, WORM_LENGTH } from '../game/worm'
import { LASGUN_AREA, THUMPER_AREA } from './helpCopy'

/**
 * Plain-English "New to Dune? Quick Guide" copy, quick facts, and glossary.
 * Every gameplay number is derived from the rules constants so the guide cannot drift.
 */

export const HELP_TABS = [
  { id: 'steps', label: 'Step-by-step' },
  { id: 'quick', label: 'New to Dune? Quick Guide' },
] as const

export type HelpTabId = (typeof HELP_TABS)[number]['id']

export type NewcomerSectionId =
  | 'overview'
  | 'fleet'
  | 'regular'
  | 'special'
  | 'sandworms'
  | 'winning'
  | 'friend'

export type NewcomerSection = {
  readonly id: NewcomerSectionId
  readonly title: string
  readonly summary: string
  readonly lines: readonly string[]
}

const THUMPER_SIDE = 2 * THUMPER_RADIUS + 1
const MIN_SHIP_SIZE = Math.min(...FLEET.map((s) => s.size))
const MAX_SHIP_SIZE = Math.max(...FLEET.map((s) => s.size))
const shipSize = (id: string) => FLEET.find((s) => s.id === id)?.size ?? 0

export const NEWCOMER_SECTIONS: readonly NewcomerSection[] = [
  {
    id: 'overview',
    title: 'The game in one line',
    summary:
      'It is Battleship set on a desert planet: hide your fleet, then find and sink the enemy fleet first.',
    lines: [
      'You and your opponent each hide a fleet of desert vehicles on a secret grid.',
      'Take turns firing at the other grid to find and sink every ship.',
      'You do not need to know anything about Dune to play.',
    ],
  },
  {
    id: 'fleet',
    title: 'Your fleet and the board',
    summary: `Place ${FLEET.length} ships on a ${BOARD_SIZE}x${BOARD_SIZE} grid, working around blocked rock spaces.`,
    lines: [
      `Your ${FLEET.length} ships are ${MIN_SHIP_SIZE} to ${MAX_SHIP_SIZE} squares long: a Sandcrawler (mining crawler), a Carryall (cargo flyer), two Spice Harvesters (resource collectors), and an Ornithopter (winged scout).`,
      `Both boards share the same ${ROCK_COUNT} rocks, which can join into boulders up to ${MAX_CLUSTER} squares wide.`,
      'Ships cannot sit on rocks, and rocks block shots during battle.',
    ],
  },
  {
    id: 'regular',
    title: 'Regular weapon',
    summary:
      'Your regular weapon is always ready, fires at one square, and shows a hit, miss, or rock result.',
    lines: [
      'Pick any unshot square on the enemy board to fire your regular shot (a Maula Pistol dart or Harkonnen Artillery shell).',
      'A red X means a hit, a small ring means a miss on empty sand, and a cracked rock means a wasted shot on a boulder.',
      'After your shot lands, the other side takes a turn.',
    ],
  },
  {
    id: 'special',
    title: 'Special weapon',
    summary: `A bigger attack that hits an area: earn a charge every ${POWER_RECHARGE_MOVES} moves (up to ${POWER_MAX_CHARGES} stored), and it only hurts the enemy.`,
    lines: [
      `The Fremen (desert fighters) Thumper Strike plants a ground-pounding stake to call a worm on a ${THUMPER_AREA} square.`,
      `The House Harkonnen (industrial faction) Lasgun Strike fires a laser beam across a line of ${LASGUN_LENGTH} squares (${LASGUN_AREA}).`,
      'Specials never hurt your own fleet. The Thumper cannot aim over rocks or wrecks, while the Lasgun passes over rocks.',
    ],
  },
  {
    id: 'sandworms',
    title: 'Sandworms',
    summary: `A giant desert sandworm strikes every ${WORM_INTERVAL} of your moves, with a warning one move before.`,
    lines: [
      `One move ahead of time, worm sign (a shake and glowing squares) warns you where the ${WORM_LENGTH}-square strike will hit.`,
      'The worm hits any ship in its path and marks empty sand as empty so you do not waste shots there.',
      'A sandworm cannot strike rocks or sunken wrecks. The enemy’s worm strikes your board the same way.',
    ],
  },
  {
    id: 'winning',
    title: 'Sinking ships and winning',
    summary:
      'A ship sinks when all of its squares are hit, and you win by sinking the whole enemy fleet.',
    lines: [
      'When every square of a ship is hit, its grey wreck appears on the board.',
      'Sink every enemy ship before yours are sunk to win the match.',
      'If a sandworm sinks the last ship on both sides at once, the match is a draw.',
    ],
  },
  {
    id: 'friend',
    title: 'Playing a friend',
    summary: 'Share a short room code or link to play a live match against a friend.',
    lines: [
      'Pick Play a Friend on the start screen, create a room, and send the 5–6 character code or join link.',
      'Once your friend joins, both players pick different factions and place their fleets.',
      'When both sides are ready, the game server picks who starts.',
    ],
  },
]

export type QuickFact = {
  readonly label: string
  readonly value: string
}

export const QUICK_FACTS: readonly QuickFact[] = [
  { label: 'Board size', value: `${BOARD_SIZE}x${BOARD_SIZE} grid` },
  { label: 'Fleet', value: `${FLEET.length} ships per side` },
  { label: 'Sandworm', value: `Every ${WORM_INTERVAL} moves (${WORM_LENGTH}-square line)` },
  { label: 'Special charge', value: `Every ${POWER_RECHARGE_MOVES} moves` },
  { label: 'Max stored', value: `Up to ${POWER_MAX_CHARGES} charges` },
]

export const FACTIONS_NOTE =
  'Both factions play the same and differ only in look, weapon names, and special attack.'

export type GlossaryEntry = {
  readonly term: string
  readonly definition: string
  /** Lowercase patterns used to check that UI copy terms are covered in the glossary. */
  readonly matches: readonly string[]
}

export const GLOSSARY: readonly GlossaryEntry[] = [
  {
    term: 'Arrakis',
    definition: 'The desert planet where the game takes place—your boards are stretches of its sand.',
    matches: ['arrakis'],
  },
  {
    term: 'Spice',
    definition:
      'A prized desert resource; when your shot hits a ship, the game announces "Spice spilled."',
    matches: ['spice'],
  },
  {
    term: 'Sandworm',
    definition: `A giant underground desert worm that strikes a ${WORM_LENGTH}-square line every ${WORM_INTERVAL} moves.`,
    matches: ['sandworm'],
  },
  {
    term: 'Fremen',
    definition:
      'Desert fighters who are one playable faction, with sand-toned ships and the Thumper Strike.',
    matches: ['fremen'],
  },
  {
    term: 'House Harkonnen',
    definition:
      'An industrial rival house who are the other playable faction, with dark iron ships and the Lasgun Strike.',
    matches: ['house harkonnen', 'harkonnen'],
  },
  {
    term: 'Ornithopter',
    definition: `A winged desert aircraft—your smallest ship (${shipSize('ornithopter')} squares).`,
    matches: ['ornithopter'],
  },
  {
    term: 'Spice Harvester',
    definition: `A heavy vehicle that gathers spice—you place two of these ships (${shipSize('harvester-a')} squares each).`,
    matches: ['spice harvester', 'harvester'],
  },
  {
    term: 'Carryall',
    definition: `A large cargo flyer that lifts harvesters—your second-largest ship (${shipSize('carryall')} squares).`,
    matches: ['carryall'],
  },
  {
    term: 'Sandcrawler',
    definition: `A massive treaded desert factory—your largest ship (${shipSize('sandcrawler')} squares).`,
    matches: ['sandcrawler'],
  },
  {
    term: 'Thumper',
    definition: `A stake that pounds the sand to call a worm—the Fremen ${THUMPER_SIDE}x${THUMPER_SIDE} special attack.`,
    matches: ['thumper'],
  },
  {
    term: 'Lasgun',
    definition: `A high-powered laser beam—the House Harkonnen ${LASGUN_LENGTH}-square line special attack.`,
    matches: ['lasgun'],
  },
  {
    term: 'Maula Pistol',
    definition: 'A spring-loaded dart gun—the Fremen regular single-square weapon.',
    matches: ['maula pistol', 'maula'],
  },
  {
    term: 'Worm sign',
    definition: 'A ground shake and glowing squares that warn you one move before a sandworm hits.',
    matches: ['worm sign'],
  },
  {
    term: 'Sietch',
    definition:
      'A hidden rock shelter used by desert tribes, mentioned in Fremen end-of-match messages.',
    matches: ['sietch'],
  },
  {
    term: 'Baron',
    definition: 'The leader of House Harkonnen, mentioned in end-of-match messages.',
    matches: ['baron'],
  },
  {
    term: 'Erg',
    definition: 'A wide sea of open sand dunes, mentioned in end-of-match messages.',
    matches: ['erg'],
  },
]

export const NEWCOMER_PICTURE_ALT = {
  overview:
    'The Fremen and House Harkonnen flagship Sandcrawlers side by side in their faction colours.',
  fleet: `A ${BOARD_SIZE}x${BOARD_SIZE} board with all ${FLEET.length} ships placed around rock boulders.`,
  regular:
    'An enemy board showing a red X hit, two small ring misses on sand, and a cracked wasted shot on a rock.',
  thumper: `A ${THUMPER_AREA} mini grid showing the Fremen Thumper Strike area.`,
  lasgun: `A ${LASGUN_AREA} mini grid showing the House Harkonnen Lasgun Strike line.`,
  sandworms: `An enemy board showing worm sign: ${WORM_LENGTH} glowing warning squares in a line clear of rocks and wrecks.`,
  winning: 'An enemy board showing a grey sunken ship wreck alongside hits and misses.',
  friend:
    'A friend match flow showing a host sharing a 5-character room code so a guest can join.',
} as const

export type NewcomerPictureId = keyof typeof NEWCOMER_PICTURE_ALT
