import { allSunk, emptyBoard, fire, randomFleet } from './board'
import { FLEET } from './fleet'
import { DEFAULT_FACTION, matchFactions } from './faction'
import type { FactionId } from './faction'
import type { MatchEvent, MatchRecord } from './match'
import { fleetClearOfRocks, rocksForSeed } from './rocks'
import { createRng } from './rng'
import type { Board, Coord, InvalidReason, PlacedShip, ShotResult, Side } from './types'
import type { MoveCounts } from './worm'
import { applyWorm, opponent, pickWormLine, strikeEarned, warningDue } from './worm'

export type Phase = 'player-turn' | 'ai-turn' | 'over'
export type Winner = Side | 'draw'

export type GameEvent =
  | { type: 'shot'; by: Side; coord: Coord; result: ShotResult; ship?: PlacedShip }
  /** Team `by` has one move left before its worm strikes `line` on the `target` board. */
  | { type: 'worm-warning'; by: Side; target: Side; line: Coord[] }
  | {
      type: 'worm-strike'
      by: Side
      target: Side
      line: Coord[]
      hits: { side: Side; coord: Coord; ship: PlacedShip }[]
      sunk: { side: Side; ship: PlacedShip }[]
    }
  | { type: 'game-over'; winner: Winner }

export type GameState = {
  readonly phase: Phase
  /** 1-based. A round is one player move followed by one AI move. */
  readonly round: number
  /** The human's fleet (the AI fires here). */
  readonly player: Board
  /** The AI's fleet (the human fires here). */
  readonly ai: Board
  readonly rngState: number
  /** Moves each team has made. Every 5th one calls a worm strike on the other team's board. */
  readonly moves: MoveCounts
  /** Worm sign on each board: the line the next strike on that board will hit, or null. */
  readonly wormSign: Readonly<Record<Side, readonly Coord[] | null>>
  readonly winner: Winner | null
  readonly events: readonly GameEvent[]
  /** Replay data: seed, rocks, fleets and the ordered shot/worm log. */
  readonly match: MatchRecord
}

export type NewGameOptions = {
  /** Overrides the rocks derived from the seed (tests and replays). */
  readonly rocks?: readonly Coord[]
  /** The player's faction. The bot always gets the other one. */
  readonly playerFaction?: FactionId
}

export type StepResult =
  { ok: true; state: GameState; events: GameEvent[] } | { ok: false; reason: InvalidReason }

/**
 * One move by a team: a shot today, a special attack later. Every move counts toward the worm.
 * `check` runs before anything resolves. `resolve` applies the move to the state and appends its
 * events. `order` says how the move resolves against the worm strike it earns:
 * - 'before-worm': the move lands first, then the strike (shots: the target was chosen on the
 *   board as it stood, so the worm must not take the cell first).
 * - 'after-worm': the strike lands first, then the move resolves on the struck board (special
 *   attacks). If the strike ends the match, the move does not resolve.
 */
export type Move = {
  readonly check: (state: GameState, by: Side) => InvalidReason | null
  readonly resolve: (state: GameState, by: Side, events: GameEvent[]) => GameState
  readonly order: 'before-worm' | 'after-worm'
}

/** Starts a match. Rocks come from the seed, and both boards get the same layout. */
export function newGame(
  playerShips: readonly PlacedShip[],
  seed: number,
  options: NewGameOptions = {},
): GameState {
  const rocks = [...(options.rocks ?? rocksForSeed(seed))]
  if (!fleetClearOfRocks(playerShips, rocks)) throw new Error('A ship is placed on a boulder')
  const rng = createRng(seed)
  const ai: Board = { ...emptyBoard(rocks), ships: randomFleet(rng, FLEET, rocks) }
  const player: Board = { ...emptyBoard(rocks), ships: [...playerShips] }
  return {
    phase: 'player-turn',
    round: 1,
    player,
    ai,
    rngState: rng.state,
    moves: { player: 0, ai: 0 },
    wormSign: { player: null, ai: null },
    winner: null,
    events: [],
    match: {
      version: 1,
      seed,
      factions: matchFactions(options.playerFaction ?? DEFAULT_FACTION),
      rocks,
      fleets: { player: [...playerShips], ai: [...ai.ships] },
      events: [],
    },
  }
}

function toMatchEvent(event: GameEvent, round: number): MatchEvent | null {
  switch (event.type) {
    case 'shot':
      return { type: 'shot', round, by: event.by, coord: event.coord, result: event.result }
    case 'worm-warning':
      return { type: 'worm-warning', round, by: event.by, target: event.target, line: event.line }
    case 'worm-strike':
      return {
        type: 'worm-strike',
        round,
        by: event.by,
        target: event.target,
        line: event.line,
        hits: event.hits.map(({ side, coord }) => ({ side, coord })),
      }
    case 'game-over':
      return null
  }
}

function winnerOf(state: GameState): Winner | null {
  const playerLost = allSunk(state.player)
  const aiLost = allSunk(state.ai)
  if (playerLost && aiLost) return 'draw'
  if (aiLost) return 'player'
  if (playerLost) return 'ai'
  return null
}

function finishIfOver(state: GameState, events: GameEvent[]): GameState {
  const winner = winnerOf(state)
  if (!winner) return state
  const ev: GameEvent = { type: 'game-over', winner }
  events.push(ev)
  return { ...state, phase: 'over', winner }
}

const boardOf = (state: GameState, side: Side): Board =>
  side === 'player' ? state.player : state.ai
const withBoard = (state: GameState, side: Side, board: Board): GameState =>
  side === 'player' ? { ...state, player: board } : { ...state, ai: board }

/** Counts one move for `side`. Every move type calls this exactly once. */
export function recordMove(state: GameState, side: Side): GameState {
  return { ...state, moves: { ...state.moves, [side]: state.moves[side] + 1 } }
}

/** True if `side`'s last counted move earned a worm strike that has not landed yet. */
export function wormStrikeDue(state: GameState, side: Side): boolean {
  return strikeEarned(state.moves[side]) && state.wormSign[opponent(side)] !== null
}

/**
 * Lands the strike `side` has earned on the board it attacks, then runs the win check (the worm
 * can sink the last ship). Does nothing if no strike is due.
 */
export function resolveWormStrike(state: GameState, side: Side, events: GameEvent[]): GameState {
  const target = opponent(side)
  const line = state.wormSign[target]
  if (!line || !strikeEarned(state.moves[side])) return state
  const res = applyWorm(boardOf(state, target), line)
  events.push({
    type: 'worm-strike',
    by: side,
    target,
    line: [...line],
    hits: res.hits.map((h) => ({ side: target, ...h })),
    sunk: res.sunk.map((ship) => ({ side: target, ship })),
  })
  const next = withBoard(state, target, res.board)
  return finishIfOver({ ...next, wormSign: { ...next.wormSign, [target]: null } }, events)
}

/** Calls worm sign on the opposing board when `side`'s next move will earn a strike. */
export function callWormSign(state: GameState, side: Side, events: GameEvent[]): GameState {
  if (!warningDue(state.moves[side])) return state
  const target = opponent(side)
  const rng = createRng(state.rngState)
  const line = pickWormLine(rng)
  events.push({ type: 'worm-warning', by: side, target, line })
  return { ...state, rngState: rng.state, wormSign: { ...state.wormSign, [target]: line } }
}

function passTurn(state: GameState, by: Side): GameState {
  return by === 'player'
    ? { ...state, phase: 'ai-turn' }
    : { ...state, phase: 'player-turn', round: state.round + 1 }
}

/**
 * Plays one move: count it, land it and the worm strike it may earn in the move's order, run the
 * win check after each, call worm sign if the next move earns a strike, then pass the turn.
 */
export function playMove(state: GameState, by: Side, move: Move): StepResult {
  if (state.phase === 'over') return { ok: false, reason: 'game-over' }
  if (state.phase !== (by === 'player' ? 'player-turn' : 'ai-turn')) {
    return { ok: false, reason: 'not-your-turn' }
  }
  const invalid = move.check(state, by)
  if (invalid) return { ok: false, reason: invalid }

  const events: GameEvent[] = []
  let next = recordMove(state, by)
  if (move.order === 'after-worm') next = resolveWormStrike(next, by, events)
  if (next.phase !== 'over') next = finishIfOver(move.resolve(next, by, events), events)
  if (next.phase !== 'over' && move.order === 'before-worm') {
    next = resolveWormStrike(next, by, events)
  }
  if (next.phase !== 'over') next = passTurn(callWormSign(next, by, events), by)
  const logged = events.flatMap((e) => toMatchEvent(e, state.round) ?? [])
  const match = { ...next.match, events: [...next.match.events, ...logged] }
  return { ok: true, state: { ...next, events: [...state.events, ...events], match }, events }
}

/** A single shot at `coord` on the board the shooter attacks. */
export function shotMove(coord: Coord): Move {
  return {
    order: 'before-worm',
    check: (state, by) => {
      const outcome = fire(boardOf(state, opponent(by)), coord)
      return outcome.ok ? null : outcome.reason
    },
    resolve: (state, by, events) => {
      const target = opponent(by)
      const outcome = fire(boardOf(state, target), coord)
      if (!outcome.ok) throw new Error(`shot became illegal: ${outcome.reason}`)
      events.push({ type: 'shot', by, coord, result: outcome.result, ship: outcome.ship })
      return withBoard(state, target, outcome.board)
    },
  }
}

export const playerFire = (state: GameState, coord: Coord): StepResult =>
  playMove(state, 'player', shotMove(coord))

export const aiFire = (state: GameState, coord: Coord): StepResult =>
  playMove(state, 'ai', shotMove(coord))
