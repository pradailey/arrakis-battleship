import { isRock, isStruck, sameCoord } from './board'
import type { GameState, Move } from './game'
import { newGame, playMove, powerMove, powerOf, shotMove } from './game'
import type { MatchRecord } from './match'
import { powerArea, powerUnlocked } from './powers'
import type { Side } from './types'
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

/**
 * Checks every special attack in a record against the rules, replaying the match to see the board
 * each one met: at most one per team, only after the team's 10th move, and every cell it fired a
 * new, in-area, non-rock cell. Returns one message per violation.
 */
export function powerRecordErrors(record: MatchRecord): string[] {
  const errors: string[] = []
  let state = newGame(record.fleets.player, record.seed, {
    rocks: record.rocks,
    playerFaction: record.factions.player,
  })
  const used: Record<Side, number> = { player: 0, ai: 0 }
  record.events.forEach((e, index) => {
    if (!isMoveEvent(e)) return
    const fail = (msg: string) => errors.push(`${e.by} ${msg} (event ${index})`)
    if (e.type === 'power') {
      used[e.by]++
      if (used[e.by] > 1) fail('used its special twice')
      if (!powerUnlocked(state.moves[e.by])) fail(`used its special on move ${e.move}`)
      if (e.move !== state.moves[e.by] + 1) fail(`special logged as move ${e.move}`)
      if (e.power !== powerOf(state, e.by)) fail(`used the other faction's special`)
      const area = powerArea(e.power, e.target)
      const enemy = e.by === 'player' ? state.ai : state.player
      const seen = new Set<string>()
      for (const { coord } of e.shots) {
        const k = `${coord.r},${coord.c}`
        if (seen.has(k)) fail(`fired ${k} twice`)
        seen.add(k)
        if (!area.some((cell) => sameCoord(cell, coord))) fail(`fired ${k} outside its area`)
        if (isRock(enemy.rocks, coord)) fail(`fired a rock at ${k}`)
        if (isStruck(enemy, coord)) fail(`re-fired ${k}`)
      }
    }
    const move: Move =
      e.type === 'shot'
        ? shotMove(e.coord)
        : powerMove({ coord: e.target.coord, orientation: e.target.orientation })
    const res = playMove(state, e.by, move)
    if (!res.ok) {
      fail(`made an illegal move: ${res.reason}`)
      return
    }
    state = res.state
  })
  return errors
}
