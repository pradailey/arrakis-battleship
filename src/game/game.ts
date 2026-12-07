import { allSunk, emptyBoard, fire, randomFleet } from './board'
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
}

export type StepResult =
  { ok: true; state: GameState; events: GameEvent[] } | { ok: false; reason: InvalidReason }

export function newGame(playerShips: readonly PlacedShip[], seed: number): GameState {
  const rng = createRng(seed)
  const ai: Board = { ...emptyBoard(), ships: randomFleet(rng) }
  const player: Board = { ...emptyBoard(), ships: [...playerShips] }
  return {
    phase: 'player-turn',
    round: 1,
    player,
    ai,
    rngState: rng.state,
    pendingWorm: null,
    winner: null,
    events: [],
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
  return { ok: true, state: { ...next, events: [...state.events, ...events] }, events }
}

export const playerFire = (state: GameState, coord: Coord): StepResult =>
  shoot(state, 'player', coord)

export const aiFire = (state: GameState, coord: Coord): StepResult => shoot(state, 'ai', coord)
