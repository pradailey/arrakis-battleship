import { allSunk, emptyBoard, fire, randomFleet } from './board'
import { FLEET } from './fleet'
import { DEFAULT_FACTION, matchFactions } from './faction'
import type { FactionId } from './faction'
import type { MatchEvent, MatchRecord } from './match'
import { fleetClearOfRocks, rocksForSeed } from './rocks'
import { createRng } from './rng'
import type { Board, Coord, InvalidReason, PlacedShip, ShotResult, Side } from './types'
import { applyWorm, pickWormLine, WORM_INTERVAL } from './worm'

export type Phase = 'player-turn' | 'ai-turn' | 'over'
export type Winner = Side | 'draw'

export type GameEvent =
  | { type: 'shot'; by: Side; coord: Coord; result: ShotResult; ship?: PlacedShip }
  | { type: 'worm-warning'; line: Coord[] }
  | {
      type: 'worm-strike'
      line: Coord[]
      hits: { side: Side; coord: Coord; ship: PlacedShip }[]
      sunk: { side: Side; ship: PlacedShip }[]
    }
  | { type: 'game-over'; winner: Winner }

export type GameState = {
  readonly phase: Phase
  /** 1-based. A round is one player shot followed by one AI shot. */
  readonly round: number
  /** The human's fleet (the AI fires here). */
  readonly player: Board
  /** The AI's fleet (the human fires here). */
  readonly ai: Board
  readonly rngState: number
  /** Cells the worm will swallow at the end of this round, announced one round ahead. */
  readonly pendingWorm: Coord[] | null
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
    pendingWorm: null,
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
      return { type: 'worm-warning', round, line: event.line }
    case 'worm-strike':
      return {
        type: 'worm-strike',
        round,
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

function endRound(state: GameState, events: GameEvent[]): GameState {
  let next = state
  if (next.pendingWorm && next.round % WORM_INTERVAL === 0) {
    const line = next.pendingWorm
    const p = applyWorm(next.player, line)
    const a = applyWorm(next.ai, line)
    const strike: GameEvent = {
      type: 'worm-strike',
      line,
      hits: [
        ...p.hits.map((h) => ({ side: 'player' as const, ...h })),
        ...a.hits.map((h) => ({ side: 'ai' as const, ...h })),
      ],
      sunk: [
        ...p.sunk.map((ship) => ({ side: 'player' as const, ship })),
        ...a.sunk.map((ship) => ({ side: 'ai' as const, ship })),
      ],
    }
    events.push(strike)
    next = finishIfOver({ ...next, player: p.board, ai: a.board, pendingWorm: null }, events)
    if (next.phase === 'over') return next
  }
  const round = next.round + 1
  if (round % WORM_INTERVAL === 0) {
    const rng = createRng(next.rngState)
    const line = pickWormLine(rng)
    events.push({ type: 'worm-warning', line })
    next = { ...next, rngState: rng.state, pendingWorm: line }
  }
  return { ...next, round, phase: 'player-turn' }
}

function shoot(state: GameState, by: Side, coord: Coord): StepResult {
  if (state.phase === 'over') return { ok: false, reason: 'game-over' }
  if (state.phase !== (by === 'player' ? 'player-turn' : 'ai-turn')) {
    return { ok: false, reason: 'not-your-turn' }
  }
  const target = by === 'player' ? state.ai : state.player
  const outcome = fire(target, coord)
  if (!outcome.ok) return { ok: false, reason: outcome.reason }

  const events: GameEvent[] = [
    { type: 'shot', by, coord, result: outcome.result, ship: outcome.ship },
  ]
  let next: GameState =
    by === 'player'
      ? { ...state, ai: outcome.board, phase: 'ai-turn' }
      : { ...state, player: outcome.board }
  next = finishIfOver(next, events)
  if (next.phase !== 'over' && by === 'ai') next = endRound(next, events)
  const logged = events.flatMap((e) => toMatchEvent(e, state.round) ?? [])
  const match = { ...next.match, events: [...next.match.events, ...logged] }
  return { ok: true, state: { ...next, events: [...state.events, ...events], match }, events }
}

export const playerFire = (state: GameState, coord: Coord): StepResult =>
  shoot(state, 'player', coord)

export const aiFire = (state: GameState, coord: Coord): StepResult => shoot(state, 'ai', coord)
