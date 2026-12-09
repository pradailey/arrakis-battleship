import { isMissResult } from './board'
import type { MatchFactions } from './faction'
import type { PowerId, PowerTarget } from './powers'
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
      /** The warned line, when a ship sank on it before the strike and the worm turned to `line`. */
      warned?: readonly Coord[]
    }
  /** The strike earned by `by` found no line clear of wrecks; `warned` is the sign it cancels. */
  | { type: 'worm-skip'; round: number; by: Side; target: Side; warned: readonly Coord[] | null }
  /**
   * Team `by`'s special on its `move`-th move. `shots` are the new cells fired on the attacked
   * board, `friendly` the user's own ship cells hit. It follows the worm strike the move earned.
   */
  | {
      type: 'power'
      round: number
      by: Side
      power: PowerId
      target: PowerTarget
      move: number
      shots: readonly { coord: Coord; result: ShotResult }[]
      friendly: readonly { coord: Coord }[]
      landed: boolean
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

/**
 * Shot counts for one side. A shot at a rock is wasted and counts as a miss. Every new cell a
 * special attack fires on counts as one shot; the cells it skips (rocks, already fired) do not.
 */
export function shotTally(record: MatchRecord, by: Side): ShotTally {
  const tally: ShotTally = { shots: 0, hits: 0, misses: 0, rocks: 0 }
  const count = (result: ShotResult) => {
    tally.shots++
    if (isMissResult(result)) tally.misses++
    else tally.hits++
    if (result === 'rock') tally.rocks++
  }
  for (const e of record.events) {
    if (e.by !== by) continue
    if (e.type === 'shot') count(e.result)
    else if (e.type === 'power') for (const shot of e.shots) count(shot.result)
  }
  return tally
}
