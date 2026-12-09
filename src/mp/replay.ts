import { allSunk, emptyBoard, fire, isRock, isStruck } from '../game'
import type { Board, Coord, MatchRecord, Side } from '../game'
import type { GameOverPayload, Seat } from '../shared/protocol'
import { mapGameOverToMatchRecord, mapWinner, otherSeat, seatToSide } from './protocolMapper'

export type MultiplayerReplayStep = {
  readonly index: number
  readonly round: number
  readonly playerBoard: Board
  readonly opponentBoard: Board
}

export type MultiplayerReplayResult =
  | {
      readonly ok: true
      readonly record: MatchRecord
      readonly playerBoard: Board
      readonly opponentBoard: Board
      readonly steps: readonly MultiplayerReplayStep[]
      readonly winner: ReturnType<typeof mapWinner>
    }
  | {
      readonly ok: false
      readonly error: string
    }

function cloneBoard(board: Board): Board {
  return {
    ships: board.ships,
    rocks: board.rocks,
    struck: board.struck.map((row) => [...row]),
  }
}

function markStruck(board: Board, coord: Coord): Board {
  if (isStruck(board, coord)) return board
  const struck = board.struck.map((row, r) =>
    r === coord.r ? row.map((v, c) => (c === coord.c ? true : v)) : row,
  )
  return { ...board, struck }
}

/**
 * Replays a finished multiplayer match from the `GameOverPayload` sent by the server at game over.
 * Reconstructs both boards from `fleets` and `rocks`, applies every shot, special attack, and worm
 * strike in order, verifies each shot result against the actual fleets, and returns the step-by-step
 * board history plus the `MatchRecord`.
 */
export function replayMultiplayerMatch(
  payload: GameOverPayload,
  mySeat: Seat,
): MultiplayerReplayResult {
  const opp = otherSeat(mySeat)
  let playerBoard: Board = {
    ...emptyBoard(payload.rocks),
    ships: [...payload.fleets[mySeat]],
  }
  let opponentBoard: Board = {
    ...emptyBoard(payload.rocks),
    ships: [...payload.fleets[opp]],
  }
  const steps: MultiplayerReplayStep[] = [
    {
      index: 0,
      round: 0,
      playerBoard: cloneBoard(playerBoard),
      opponentBoard: cloneBoard(opponentBoard),
    },
  ]

  const getTarget = (side: Side): Board => (side === 'player' ? playerBoard : opponentBoard)
  const setTarget = (side: Side, board: Board) => {
    if (side === 'player') playerBoard = board
    else opponentBoard = board
  }

  for (let i = 0; i < payload.events.length; i++) {
    const ev = payload.events[i]
    if (!ev) continue
    if (ev.type === 'shot') {
      const by = seatToSide(ev.by, mySeat)
      const targetSide: Side = by === 'player' ? 'ai' : 'player'
      const res = fire(getTarget(targetSide), ev.coord)
      if (!res.ok) {
        return { ok: false, error: `Event ${i}: illegal shot (${res.reason})` }
      }
      if (res.result !== ev.result) {
        return {
          ok: false,
          error: `Event ${i}: expected shot result "${ev.result}", got "${res.result}"`,
        }
      }
      setTarget(targetSide, res.board)
    } else if (ev.type === 'power') {
      const by = seatToSide(ev.by, mySeat)
      const targetSide: Side = by === 'player' ? 'ai' : 'player'
      let target = getTarget(targetSide)
      for (const s of ev.shots) {
        if (isRock(target.rocks, s.coord)) {
          return { ok: false, error: `Event ${i}: power shot struck a rock` }
        }
        const res = fire(target, s.coord)
        if (!res.ok) {
          return { ok: false, error: `Event ${i}: illegal power shot (${res.reason})` }
        }
        if (res.result !== s.result) {
          return {
            ok: false,
            error: `Event ${i}: expected power shot result "${s.result}", got "${res.result}"`,
          }
        }
        target = res.board
      }
      setTarget(targetSide, target)
    } else if (ev.type === 'worm-strike') {
      const targetSide = seatToSide(ev.target, mySeat)
      let target = getTarget(targetSide)
      for (const h of ev.hits) {
        const hitSide = seatToSide(h.seat, mySeat)
        if (hitSide === targetSide) {
          target = markStruck(target, h.coord)
        } else {
          setTarget(hitSide, markStruck(getTarget(hitSide), h.coord))
        }
      }
      for (const m of ev.marks) {
        target = markStruck(target, m)
      }
      setTarget(targetSide, target)
    }
    steps.push({
      index: i + 1,
      round: ev.round,
      playerBoard: cloneBoard(playerBoard),
      opponentBoard: cloneBoard(opponentBoard),
    })
  }

  if (payload.reason === 'fleet-sunk') {
    const playerDead = allSunk(playerBoard)
    const oppDead = allSunk(opponentBoard)
    const expectedWinner =
      playerDead && oppDead ? 'draw' : oppDead ? 'player' : playerDead ? 'ai' : null
    const actualWinner = mapWinner(payload.winner, mySeat)
    if (expectedWinner !== actualWinner) {
      return {
        ok: false,
        error: `Fleet-sunk winner mismatch: expected "${expectedWinner}", got "${actualWinner}"`,
      }
    }
  }

  return {
    ok: true,
    record: mapGameOverToMatchRecord(payload, mySeat),
    playerBoard,
    opponentBoard,
    steps,
    winner: mapWinner(payload.winner, mySeat),
  }
}
