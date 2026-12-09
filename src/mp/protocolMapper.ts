import { BOARD_SIZE, cellsOf, emptyBoard, isRock } from '../game'
import type {
  Board,
  BoardView,
  CellView,
  Coord,
  MatchEvent,
  MatchRecord,
  PlacedShip,
  Side,
  Winner,
} from '../game'
import type { MatchFactions } from '../game/faction'
import type {
  GameOverPayload,
  MpReplayEvent,
  MpWinner,
  PublicBattleEvent,
  PublicBattleState,
  PublicOpponentBoard,
  PublicOwnBoard,
  Seat,
  SeatFactions,
} from '../shared/protocol'
import type { OpponentBoardView, SessionBattleEvent, SessionPhase } from '../shared/session'

/** Maps a protocol seat ('host' | 'guest') to the local player's perspective ('player' | 'ai'). */
export function seatToSide(seat: Seat, mySeat: Seat): Side {
  return seat === mySeat ? 'player' : 'ai'
}

export function otherSeat(seat: Seat): Seat {
  return seat === 'host' ? 'guest' : 'host'
}

export function mapWinner(winner: MpWinner, mySeat: Seat): Winner {
  if (winner === 'draw') return 'draw'
  return seatToSide(winner, mySeat)
}

export function mapFactions(factions: SeatFactions, mySeat: Seat): MatchFactions {
  return {
    player: factions[mySeat],
    ai: factions[otherSeat(mySeat)],
  }
}

export function mapTurnToPhase(turn: Seat | null, mySeat: Seat): SessionPhase {
  if (turn === null) return 'over'
  return turn === mySeat ? 'player-turn' : 'opponent-turn'
}

/** Creates an initial OpponentBoardView with all non-rock cells unknown and no sunk ships. */
export function createEmptyOpponentBoard(
  rocks: readonly Coord[],
  fleetSize = 5,
): OpponentBoardView {
  const struck = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => false),
  )
  const view: CellView[][] = Array.from({ length: BOARD_SIZE }, (_, r) =>
    Array.from({ length: BOARD_SIZE }, (_, c) => (isRock(rocks, { r, c }) ? 'rock' : 'unknown')),
  )
  return {
    rocks: [...rocks],
    struck,
    view,
    sunkShips: [],
    fleetSize,
  }
}

/** Maps a `state-sync` ownBoard snapshot into a local `Board`. */
export function mapOwnBoard(ownBoard: PublicOwnBoard, rocks: readonly Coord[]): Board {
  return {
    ships: [...ownBoard.ships],
    rocks: [...rocks],
    struck: ownBoard.struck.map((row) => [...row]),
  }
}

/** Maps a `state-sync` opponentBoard snapshot into an `OpponentBoardView`. */
export function mapOpponentBoard(
  opponentBoard: PublicOpponentBoard,
  rocks: readonly Coord[],
): OpponentBoardView {
  return {
    rocks: [...rocks],
    struck: opponentBoard.struck.map((row) => [...row]),
    view: opponentBoard.view.map((row) => [...row]),
    sunkShips: [...opponentBoard.sunkShips],
    fleetSize: opponentBoard.fleetSize,
  }
}

/** Maps a public battle event from the wire into the local perspective `SessionBattleEvent`. */
export function mapPublicBattleEvent(ev: PublicBattleEvent, mySeat: Seat): SessionBattleEvent {
  switch (ev.type) {
    case 'shot':
      return {
        type: 'shot',
        by: seatToSide(ev.by, mySeat),
        coord: ev.coord,
        result: ev.result,
        weapon: ev.weapon,
        ...(ev.sunkShip ? { ship: ev.sunkShip } : {}),
      }
    case 'power':
      return {
        type: 'power',
        by: seatToSide(ev.by, mySeat),
        power: ev.power,
        target: ev.target,
        area: ev.area,
        shots: ev.shots.map((s) => ({ coord: s.coord, result: s.result })),
        sunk: ev.sunk.map((s) => ({ side: seatToSide(s.seat, mySeat), ship: s.ship })),
        landed: ev.landed,
      }
    case 'worm-warning':
      return {
        type: 'worm-warning',
        by: seatToSide(ev.by, mySeat),
        target: seatToSide(ev.target, mySeat),
        line: ev.line,
      }
    case 'worm-strike':
      return {
        type: 'worm-strike',
        by: seatToSide(ev.by, mySeat),
        target: seatToSide(ev.target, mySeat),
        line: ev.line,
        hits: ev.hits.map((h) => ({ side: seatToSide(h.seat, mySeat), coord: h.coord })),
        marks: ev.marks,
        sunk: ev.sunk.map((s) => ({ side: seatToSide(s.seat, mySeat), ship: s.ship })),
        ...(ev.warned ? { warned: ev.warned } : {}),
      }
    case 'worm-skip':
      return {
        type: 'worm-skip',
        by: seatToSide(ev.by, mySeat),
        target: seatToSide(ev.target, mySeat),
        warned: ev.warned,
      }
    case 'turn-skipped':
      return {
        type: 'turn-skipped',
        side: seatToSide(ev.seat, mySeat),
        consecutiveSkips: ev.consecutiveSkips,
      }
  }
}

function cloneStruck(grid: readonly (readonly boolean[])[]): boolean[][] {
  return grid.map((row) => [...row])
}

function cloneView(view: BoardView): CellView[][] {
  return view.map((row) => [...row])
}

function markSunkShipOnView(view: CellView[][], sunkShips: PlacedShip[], ship: PlacedShip): void {
  if (!sunkShips.some((s) => s.id === ship.id)) {
    sunkShips.push(ship)
  }
  for (const cell of cellsOf(ship)) {
    const row = view[cell.r]
    if (row) row[cell.c] = 'sunk'
  }
}

/**
 * Applies a batch of mapped `SessionBattleEvent`s to both the local player's `ownBoard` and the
 * public `opponentBoard` view, without ever needing unsunk opponent ship positions.
 */
export function applyBattleEventsToBoards(
  ownBoard: Board,
  opponentBoard: OpponentBoardView,
  events: readonly SessionBattleEvent[],
): { ownBoard: Board; opponentBoard: OpponentBoardView } {
  const ownStruck = cloneStruck(ownBoard.struck)
  const oppStruck = cloneStruck(opponentBoard.struck)
  const oppView = cloneView(opponentBoard.view)
  const oppSunk = [...opponentBoard.sunkShips]

  const strikeOwn = (coord: Coord) => {
    const row = ownStruck[coord.r]
    if (row) row[coord.c] = true
  }

  const strikeOpp = (coord: Coord, cellView: CellView) => {
    const sRow = oppStruck[coord.r]
    if (sRow) sRow[coord.c] = true
    const vRow = oppView[coord.r]
    if (vRow) vRow[coord.c] = cellView
  }

  for (const ev of events) {
    if (ev.type === 'shot') {
      if (ev.by === 'player') {
        strikeOpp(ev.coord, ev.result)
        if (ev.result === 'sunk' && ev.ship) {
          markSunkShipOnView(oppView, oppSunk, ev.ship)
        }
      } else {
        strikeOwn(ev.coord)
      }
    } else if (ev.type === 'power') {
      if (ev.by === 'player') {
        for (const s of ev.shots) {
          strikeOpp(s.coord, s.result)
        }
        for (const sunk of ev.sunk) {
          if (sunk.side === 'ai') {
            markSunkShipOnView(oppView, oppSunk, sunk.ship)
          }
        }
      } else {
        for (const s of ev.shots) {
          strikeOwn(s.coord)
        }
      }
    } else if (ev.type === 'worm-strike') {
      if (ev.target === 'ai') {
        for (const hit of ev.hits) {
          if (hit.side === 'ai') strikeOpp(hit.coord, 'hit')
        }
        for (const mark of ev.marks) {
          strikeOpp(mark, 'miss')
        }
        for (const sunk of ev.sunk) {
          if (sunk.side === 'ai') {
            markSunkShipOnView(oppView, oppSunk, sunk.ship)
          }
        }
      } else {
        for (const hit of ev.hits) {
          if (hit.side === 'player') strikeOwn(hit.coord)
        }
        for (const mark of ev.marks) {
          strikeOwn(mark)
        }
      }
    }
  }

  return {
    ownBoard: { ...ownBoard, struck: ownStruck },
    opponentBoard: {
      ...opponentBoard,
      struck: oppStruck,
      view: oppView,
      sunkShips: oppSunk,
    },
  }
}

/** Maps a `PublicBattleState` from the server into local-perspective counts and worm signs. */
export function mapBattleStateMeta(state: PublicBattleState, mySeat: Seat) {
  const opp = otherSeat(mySeat)
  return {
    phase: mapTurnToPhase(state.turn, mySeat),
    round: state.round,
    moves: { player: state.moves[mySeat], ai: state.moves[opp] },
    charges: { player: state.charges[mySeat], ai: state.charges[opp] },
    wormSign: { player: state.wormSign[mySeat], ai: state.wormSign[opp] },
    consecutiveSkips: {
      player: state.consecutiveSkips[mySeat],
      ai: state.consecutiveSkips[opp],
    },
    turnDeadline: state.turnDeadline,
  }
}

function mapReplayEvent(ev: MpReplayEvent, mySeat: Seat): MatchEvent | null {
  switch (ev.type) {
    case 'shot':
      return {
        type: 'shot',
        round: ev.round,
        by: seatToSide(ev.by, mySeat),
        coord: ev.coord,
        result: ev.result,
      }
    case 'worm-warning':
      return {
        type: 'worm-warning',
        round: ev.round,
        by: seatToSide(ev.by, mySeat),
        target: seatToSide(ev.target, mySeat),
        line: ev.line,
      }
    case 'worm-strike':
      return {
        type: 'worm-strike',
        round: ev.round,
        by: seatToSide(ev.by, mySeat),
        target: seatToSide(ev.target, mySeat),
        line: ev.line,
        hits: ev.hits.map((h) => ({ side: seatToSide(h.seat, mySeat), coord: h.coord })),
        marks: ev.marks,
        ...(ev.warned ? { warned: ev.warned } : {}),
      }
    case 'worm-skip':
      return {
        type: 'worm-skip',
        round: ev.round,
        by: seatToSide(ev.by, mySeat),
        target: seatToSide(ev.target, mySeat),
        warned: ev.warned,
      }
    case 'power':
      return {
        type: 'power',
        round: ev.round,
        by: seatToSide(ev.by, mySeat),
        power: ev.power,
        target: ev.target,
        move: ev.move,
        shots: ev.shots,
        landed: ev.landed,
      }
    case 'turn-skipped':
      return null
  }
}

/** Converts a server `GameOverPayload` into a local-perspective `MatchRecord` for stats and replay. */
export function mapGameOverToMatchRecord(payload: GameOverPayload, mySeat: Seat): MatchRecord {
  const opp = otherSeat(mySeat)
  const events: MatchEvent[] = []
  for (const ev of payload.events) {
    const mapped = mapReplayEvent(ev, mySeat)
    if (mapped) events.push(mapped)
  }
  return {
    version: 1,
    seed: payload.seed,
    factions: mapFactions(payload.factions, mySeat),
    rocks: [...payload.rocks],
    fleets: {
      player: [...payload.fleets[mySeat]],
      ai: [...payload.fleets[opp]],
    },
    events,
  }
}

/** Creates a local `Board` from own placed ships and the match's rocks. */
export function createOwnBoard(ships: readonly PlacedShip[], rocks: readonly Coord[]): Board {
  return {
    ...emptyBoard(rocks),
    ships: [...ships],
  }
}
