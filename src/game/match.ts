import { isMissResult } from './board'
import type { MatchFactions } from './faction'
import type { Coord, PlacedShip, ShotResult, Side } from './types'

/** One entry in the ordered replay log. `round` is the round the event happened in. */
export type MatchEvent =
  | { type: 'shot'; round: number; by: Side; coord: Coord; result: ShotResult }
  /** Worm sign called by team `by`, whose next move strikes `line` on the `target` board. */
  | { type: 'worm-warning'; round: number; by: Side; target: Side; line: readonly Coord[] }
  /** The strike earned by team `by` on the `target` board (always `by`'s opponent). */
  | {
      type: 'worm-strike'
      round: number
      by: Side
      target: Side
      line: readonly Coord[]
      hits: readonly { side: Side; coord: Coord }[]
    }

/**
 * Everything needed to replay a match: the seed (AI fleet, rocks, worm lines), both fleets and
 * every shot and worm event in order. New per-match data (e.g. factions) goes in as new fields.
 */
export type MatchRecord = {
  readonly version: 1
  readonly seed: number
  /** The player's chosen faction and the bot's opposite one. */
  readonly factions: MatchFactions
  readonly rocks: readonly Coord[]
  readonly fleets: Readonly<Record<Side, readonly PlacedShip[]>>
  readonly events: readonly MatchEvent[]
}

export type ShotTally = { shots: number; hits: number; misses: number; rocks: number }

/** Shot counts for one side. A shot at a rock is wasted and counts as a miss. */
export function shotTally(record: MatchRecord, by: Side): ShotTally {
  const tally: ShotTally = { shots: 0, hits: 0, misses: 0, rocks: 0 }
  for (const e of record.events) {
    if (e.type !== 'shot' || e.by !== by) continue
    tally.shots++
    if (isMissResult(e.result)) tally.misses++
    else tally.hits++
    if (e.result === 'rock') tally.rocks++
  }
  return tally
}
