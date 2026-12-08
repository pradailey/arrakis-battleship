import type { GameState, Move } from './game'
import { newGame, playMove, powerMove, shotMove } from './game'
import type { MatchRecord } from './match'
import { isMoveEvent } from './worm'

/**
 * Replays a match record move by move from its seed, fleets, rocks and factions. Worm lines and
 * the AI fleet come from the seed, so the result reproduces every shot, special attack and worm
 * event exactly. Returns null if any recorded move is illegal on replay.
 */
export function replayMatch(record: MatchRecord): GameState | null {
  let state = newGame(record.fleets.player, record.seed, {
    rocks: record.rocks,
    playerFaction: record.factions.player,
  })
  for (const e of record.events) {
    if (!isMoveEvent(e)) continue
    const move: Move =
      e.type === 'shot'
        ? shotMove(e.coord)
        : powerMove({ coord: e.target.coord, orientation: e.target.orientation })
    const res = playMove(state, e.by, move)
    if (!res.ok) return null
    state = res.state
  }
  return state
}

/** True if replaying `record` yields the same ordered event log. */
export function replayMatches(record: MatchRecord): boolean {
  const replayed = replayMatch(record)
  return (
    replayed !== null && JSON.stringify(replayed.match.events) === JSON.stringify(record.events)
  )
}
