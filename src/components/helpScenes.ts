import type { Coord, Orientation, PlacedShip } from '../game'
import { FLEET } from '../game'
import type { FactionId } from '../game/faction'
import { matchFactions } from '../game/faction'
import { WORM_LENGTH } from '../game/worm'

/** Fixed boards for the How to Play pictures. Plain data, drawn with the real board components. */
export type HelpScene = {
  /** Your board (your ships show) or the enemy board (only wrecks show). */
  readonly own: boolean
  readonly ships: readonly PlacedShip[]
  readonly rocks: readonly Coord[]
  /** Cells fired on: hits, misses and wasted boulder shots. */
  readonly struck: readonly Coord[]
  /** Ship ids drawn as wrecks. Every cell of each must be in `struck`. */
  readonly sunk: readonly string[]
  readonly worm: readonly Coord[]
  readonly last?: Coord
}

const place = (id: string, r: number, c: number, orientation: Orientation): PlacedShip => {
  const spec = FLEET.find((s) => s.id === id)!
  return { ...spec, origin: { r, c }, orientation }
}

export const shipCells = ({ origin, orientation, size }: PlacedShip): Coord[] =>
  Array.from({ length: size }, (_, i) =>
    orientation === 'h' ? { r: origin.r, c: origin.c + i } : { r: origin.r + i, c: origin.c },
  )

/** An L of three rocks, a pair and a single: the same boulder art the match draws. */
const ROCKS: readonly Coord[] = [
  { r: 1, c: 6 },
  { r: 2, c: 6 },
  { r: 2, c: 7 },
  { r: 7, c: 2 },
  { r: 7, c: 3 },
  { r: 5, c: 9 },
]

const OWN_FLEET: readonly PlacedShip[] = [
  place('sandcrawler', 0, 0, 'h'),
  place('carryall', 3, 1, 'v'),
  place('harvester-a', 4, 4, 'h'),
  place('harvester-b', 6, 8, 'v'),
  place('ornithopter', 9, 4, 'h'),
]

const ENEMY_FLEET: readonly PlacedShip[] = [
  place('sandcrawler', 0, 9, 'v'),
  place('carryall', 8, 5, 'h'),
  place('harvester-a', 3, 2, 'h'),
  place('harvester-b', 5, 5, 'v'),
  place('ornithopter', 0, 0, 'v'),
]

const enemyShip = (id: string) => ENEMY_FLEET.find((s) => s.id === id)!

const FIRE_STRUCK: readonly Coord[] = [
  { r: 3, c: 3 },
  { r: 6, c: 2 },
  { r: 1, c: 3 },
  { r: 2, c: 6 },
]

const SINK_STRUCK: readonly Coord[] = [
  ...FIRE_STRUCK,
  ...shipCells(enemyShip('harvester-a')),
  { r: 2, c: 4 },
  { r: 0, c: 9 },
]

const WORM_LINE: readonly Coord[] = Array.from({ length: WORM_LENGTH }, (_, i) => ({
  r: 5,
  c: 6 + i,
}))

const empty = { struck: [], sunk: [], worm: [] } as const

export const HELP_SCENES = {
  place: { own: true, ships: OWN_FLEET.slice(0, -1), rocks: ROCKS, ...empty },
  start: { own: true, ships: OWN_FLEET, rocks: ROCKS, ...empty },
  fire: {
    own: false,
    ships: ENEMY_FLEET,
    rocks: ROCKS,
    struck: FIRE_STRUCK,
    sunk: [],
    worm: [],
    last: { r: 3, c: 3 },
  },
  sink: {
    own: false,
    ships: ENEMY_FLEET,
    rocks: ROCKS,
    struck: SINK_STRUCK,
    sunk: ['harvester-a'],
    worm: [],
    last: { r: 3, c: 4 },
  },
  worm: {
    own: false,
    ships: ENEMY_FLEET,
    rocks: ROCKS,
    struck: SINK_STRUCK,
    sunk: ['harvester-a'],
    worm: WORM_LINE,
  },
  result: {
    own: false,
    ships: ENEMY_FLEET,
    rocks: ROCKS,
    struck: [...SINK_STRUCK, ...ENEMY_FLEET.flatMap(shipCells)],
    sunk: ENEMY_FLEET.map((s) => s.id),
    worm: [],
  },
} as const satisfies Record<string, HelpScene>

export type HelpSceneId = keyof typeof HELP_SCENES

/** The board side a scene shows: yours in your colours, the enemy's in theirs. */
export const sceneFaction = (scene: HelpScene, player: FactionId): FactionId =>
  scene.own ? player : matchFactions(player).ai
