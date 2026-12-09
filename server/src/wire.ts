import { isSunk, viewOf } from '../../src/game/board'
import type { GameEvent, GameState } from '../../src/game/game'
import type { MatchEvent } from '../../src/game/match'
import { FACTION_WEAPON } from '../../src/game/powers'
import type { PowerTarget } from '../../src/game/powers'
import type { Board, Coord, PlacedShip, Side } from '../../src/game/types'
import type {
  MpReplayEvent,
  MpWinner,
  ProtocolCoord,
  ProtocolPlacedShip,
  ProtocolPowerTarget,
  PublicBattleEvent,
  PublicBattleState,
  PublicOpponentBoard,
  PublicOwnBoard,
  Seat,
  SeatCounts,
} from '../../src/shared/protocol'

/**
 * The server runs each match on the shared single-player engine: the host plays the `player`
 * side and the guest the `ai` side. Everything leaving the server is mapped to seats here.
 */
export const sideOf = (seat: Seat): Side => (seat === 'host' ? 'player' : 'ai')
export const seatOf = (side: Side): Seat => (side === 'player' ? 'host' : 'guest')
export const otherSeat = (seat: Seat): Seat => (seat === 'host' ? 'guest' : 'host')

export const winnerSeat = (winner: Side | 'draw'): MpWinner =>
  winner === 'draw' ? 'draw' : seatOf(winner)

/** Fresh plain copies, so nothing but the schema's own fields can reach the wire. */
export const coord = ({ r, c }: Coord): ProtocolCoord => ({ r, c })
export const coords = (list: readonly Coord[]): ProtocolCoord[] => list.map(coord)
export const ship = (s: PlacedShip): ProtocolPlacedShip => ({
  id: s.id,
  name: s.name,
  size: s.size,
  origin: coord(s.origin),
  orientation: s.orientation,
})
export const ships = (list: readonly PlacedShip[]): ProtocolPlacedShip[] => list.map(ship)
export const target = (t: PowerTarget): ProtocolPowerTarget =>
  t.orientation ? { coord: coord(t.coord), orientation: t.orientation } : { coord: coord(t.coord) }

const bySeat = (counts: Readonly<Record<Side, number>>): SeatCounts => ({
  host: counts.player,
  guest: counts.ai,
})

const sunkList = (list: readonly { side: Side; ship: PlacedShip }[]) =>
  list.map((s) => ({ seat: seatOf(s.side), ship: ship(s.ship) }))

/**
 * The public form of an engine event, or null for the engine's own game-over event (the server
 * sends a game-over message instead). Unsunk ships never appear: shots carry a ship only when it
 * sank, and worm and special hits carry only the cell.
 */
export function publicEvent(e: GameEvent, state: GameState): PublicBattleEvent | null {
  switch (e.type) {
    case 'shot':
      return {
        type: 'shot',
        by: seatOf(e.by),
        coord: coord(e.coord),
        result: e.result,
        weapon: e.weapon ?? FACTION_WEAPON[state.match.factions[e.by]],
        ...(e.result === 'sunk' && e.ship ? { sunkShip: ship(e.ship) } : {}),
      }
    case 'power':
      return {
        type: 'power',
        by: seatOf(e.by),
        power: e.power,
        target: target(e.target),
        area: coords(e.area),
        shots: e.shots.map((s) => ({ coord: coord(s.coord), result: s.result })),
        sunk: sunkList(e.sunk),
        landed: e.landed,
      }
    case 'worm-warning':
      return {
        type: 'worm-warning',
        by: seatOf(e.by),
        target: seatOf(e.target),
        line: coords(e.line),
      }
    case 'worm-strike':
      return {
        type: 'worm-strike',
        by: seatOf(e.by),
        target: seatOf(e.target),
        line: coords(e.line),
        hits: e.hits.map((h) => ({ seat: seatOf(h.side), coord: coord(h.coord) })),
        marks: coords(e.marks),
        sunk: sunkList(e.sunk),
        ...(e.warned ? { warned: coords(e.warned) } : {}),
      }
    case 'worm-skip':
      return {
        type: 'worm-skip',
        by: seatOf(e.by),
        target: seatOf(e.target),
        warned: e.warned ? coords(e.warned) : null,
      }
    case 'game-over':
      return null
  }
}

/** A replay-log entry in seat terms (sent only inside game-over). */
export function replayEvent(e: MatchEvent): MpReplayEvent {
  switch (e.type) {
    case 'shot':
      return {
        type: 'shot',
        round: e.round,
        by: seatOf(e.by),
        coord: coord(e.coord),
        result: e.result,
      }
    case 'worm-warning':
      return {
        type: 'worm-warning',
        round: e.round,
        by: seatOf(e.by),
        target: seatOf(e.target),
        line: coords(e.line),
      }
    case 'worm-strike':
      return {
        type: 'worm-strike',
        round: e.round,
        by: seatOf(e.by),
        target: seatOf(e.target),
        line: coords(e.line),
        hits: e.hits.map((h) => ({ seat: seatOf(h.side), coord: coord(h.coord) })),
        marks: coords(e.marks),
        ...(e.warned ? { warned: coords(e.warned) } : {}),
      }
    case 'worm-skip':
      return {
        type: 'worm-skip',
        round: e.round,
        by: seatOf(e.by),
        target: seatOf(e.target),
        warned: e.warned ? coords(e.warned) : null,
      }
    case 'power':
      return {
        type: 'power',
        round: e.round,
        by: seatOf(e.by),
        power: e.power,
        target: target(e.target),
        move: e.move,
        shots: e.shots.map((s) => ({ coord: coord(s.coord), result: s.result })),
        landed: e.landed,
      }
  }
}

export const turnOf = (state: GameState): Seat | null =>
  state.phase === 'over' ? null : state.phase === 'player-turn' ? 'host' : 'guest'

export function publicBattleState(
  state: GameState,
  consecutiveSkips: SeatCounts,
  turnDeadline: number | null,
): PublicBattleState {
  const sign = (side: Side) => {
    const line = state.wormSign[side]
    return line ? coords(line) : null
  }
  return {
    turn: turnOf(state),
    round: state.round,
    moves: bySeat(state.moves),
    charges: bySeat(state.charges),
    wormSign: { host: sign('player'), guest: sign('ai') },
    consecutiveSkips: { ...consecutiveSkips },
    turnDeadline: state.phase === 'over' ? null : turnDeadline,
  }
}

const struckGrid = (board: Board): boolean[][] => board.struck.map((row) => [...row])

export const ownBoard = (board: Board): PublicOwnBoard => ({
  ships: ships(board.ships),
  struck: struckGrid(board),
})

/** The opponent's board as the viewer may see it: no ship that is still afloat. */
export const opponentBoard = (board: Board): PublicOpponentBoard => ({
  view: viewOf(board).map((row) => [...row]),
  struck: struckGrid(board),
  sunkShips: ships(board.ships.filter((s) => isSunk(board, s))),
  fleetSize: board.ships.length,
})

export const boardOf = (state: GameState, seat: Seat): Board =>
  seat === 'host' ? state.player : state.ai
