import { cellsOf } from './board'
import type { MatchRecord } from './match'
import { shotTally, wormTally } from './match'
import type { PowerId } from './powers'
import { FACTION_POWER } from './powers'
import type { Coord, Side } from './types'

/** End-of-match numbers for the human player, derived only from the match record. */
export type MatchStats = Readonly<{
  /** Shots the player fired, including wasted rock shots. */
  shots: number
  hits: number
  /** Misses, with rock shots counted as misses. */
  misses: number
  /** Whole percent, 0-100. Rock shots count as misses. 0 when no shots were fired. */
  accuracy: number
  /** Player ships sunk by enemy fire or the worm. */
  shipsLost: number
  /** Enemy ships sunk by the player's fire or the worm. */
  enemyShipsSunk: number
  fleetSize: number
  enemyFleetSize: number
  /** Rounds played. A round is one player shot and one enemy reply. */
  turns: number
  /** The player's special attack: how often and from which move it was used, and what it hit. */
  power: Readonly<{
    id: PowerId
    used: boolean
    /** Number of times it was fired. */
    uses: number
    /** The player's move number of the first use, or null. */
    move: number | null
    /** New hits on the enemy fleet, over every use. */
    hits: number
  }>
  /**
   * The worms the player's moves called onto the enemy dunes: ship cells they hit and empty cells
   * they marked. Neither counts as the player's shots, hits or misses.
   */
  worm: Readonly<{ hits: number; marks: number }>
}>

const keyOf = ({ r, c }: Coord) => `${r},${c}`
const other = (side: Side): Side => (side === 'player' ? 'ai' : 'player')

const isHit = (result: string) => result === 'hit' || result === 'sunk'

/** Cells on `side`'s board that took damage: enemy hits, worm hits and special-attack hits. */
function damagedCells(record: MatchRecord, side: Side): Set<string> {
  const damaged = new Set<string>()
  for (const e of record.events) {
    if (e.type === 'shot' && e.by === other(side) && isHit(e.result)) {
      damaged.add(keyOf(e.coord))
    } else if (e.type === 'worm-strike') {
      for (const hit of e.hits) if (hit.side === side) damaged.add(keyOf(hit.coord))
    } else if (e.type === 'power' && e.by === other(side)) {
      for (const shot of e.shots) if (isHit(shot.result)) damaged.add(keyOf(shot.coord))
    }
  }
  return damaged
}

/** The player's special attack, read from the match record. */
export function powerStats(record: MatchRecord, side: Side = 'player'): MatchStats['power'] {
  const uses = record.events.flatMap((e) => (e.type === 'power' && e.by === side ? [e] : []))
  const first = uses[0]
  if (!first) {
    return { id: FACTION_POWER[record.factions[side]], used: false, uses: 0, move: null, hits: 0 }
  }
  return {
    id: first.power,
    used: true,
    uses: uses.length,
    move: first.move,
    hits: uses.reduce((n, e) => n + e.shots.filter((s) => isHit(s.result)).length, 0),
  }
}

/** Number of `side`'s ships with every cell damaged. */
export function shipsSunkOn(record: MatchRecord, side: Side): number {
  const damaged = damagedCells(record, side)
  return record.fleets[side].filter((ship) => cellsOf(ship).every((c) => damaged.has(keyOf(c))))
    .length
}

/** Accuracy as a whole percent. Rounded down so 99.5% never shows as a perfect 100%. */
export function accuracyPercent(hits: number, shots: number): number {
  if (!Number.isFinite(shots) || shots <= 0 || !Number.isFinite(hits) || hits <= 0) return 0
  return Math.floor((Math.min(hits, shots) / shots) * 100)
}

export function roundsPlayed(record: MatchRecord): number {
  return record.events.reduce((max, e) => Math.max(max, e.round), 0)
}

export function matchStats(record: MatchRecord): MatchStats {
  const tally = shotTally(record, 'player')
  return {
    shots: tally.shots,
    hits: tally.hits,
    misses: tally.misses,
    accuracy: accuracyPercent(tally.hits, tally.shots),
    shipsLost: shipsSunkOn(record, 'player'),
    enemyShipsSunk: shipsSunkOn(record, 'ai'),
    fleetSize: record.fleets.player.length,
    enemyFleetSize: record.fleets.ai.length,
    turns: roundsPlayed(record),
    power: powerStats(record),
    worm: wormTally(record, 'player'),
  }
}
