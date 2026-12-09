import type { Difficulty } from '../ai'
import { chooseAiMove } from '../ai'
import type { Coord, GameEvent, GameState, InvalidReason, PlacedShip, PowerTarget } from '../game'
import {
  createRng,
  isSunk,
  newGame,
  playerFire,
  playerPower,
  playMove,
  powerMove,
  randomSeed,
  shotMove,
  viewOf,
} from '../game'
import type { FactionId } from '../game/faction'
import type { ErrorCode } from '../shared/protocol'
import type {
  MatchSession,
  MatchSessionEvent,
  MatchSessionListener,
  MatchSessionState,
  OpponentBoardView,
  SessionBattleEvent,
  SessionPhase,
} from '../shared/session'

/** Short pause after the player's shot animation settles before the AI fires back. */
export const LOCAL_AI_DELAY_MS = 160
export const LOCAL_REDUCED_AI_DELAY_MS = 80

function mapInvalidReason(reason: InvalidReason): { code: ErrorCode; message: string } {
  switch (reason) {
    case 'not-your-turn':
      return { code: 'NOT_YOUR_TURN', message: 'Not your turn.' }
    case 'out-of-bounds':
      return { code: 'OUT_OF_BOUNDS', message: 'Target is out of bounds.' }
    case 'repeat':
      return { code: 'ALREADY_STRUCK', message: 'Cell has already been struck.' }
    case 'power-locked':
      return { code: 'POWER_LOCKED', message: 'Special weapon is not charged.' }
    case 'rock-blocked':
      return { code: 'ROCK_BLOCKED', message: 'Rock blocks the worm.' }
    case 'wreck-blocked':
      return { code: 'WRECK_BLOCKED', message: 'A sunken wreck blocks the worm.' }
    default:
      return { code: 'INVALID_STATE', message: 'Invalid move.' }
  }
}

function mapPhase(phase: GameState['phase']): SessionPhase {
  if (phase === 'player-turn') return 'player-turn'
  if (phase === 'ai-turn') return 'opponent-turn'
  return 'over'
}

function toOpponentBoardView(state: GameState): OpponentBoardView {
  return {
    rocks: state.ai.rocks,
    struck: state.ai.struck,
    view: viewOf(state.ai),
    sunkShips: state.ai.ships.filter((ship) => isSunk(state.ai, ship)),
    fleetSize: state.ai.ships.length,
  }
}

function mapGameEvent(ev: GameEvent): SessionBattleEvent {
  // GameEvent is structurally compatible with SessionBattleEvent.
  return ev
}

function toSessionState(game: GameState): MatchSessionState {
  return {
    mode: 'local',
    phase: mapPhase(game.phase),
    round: game.round,
    seed: game.match.seed,
    factions: game.match.factions,
    ownBoard: game.player,
    opponentBoard: toOpponentBoardView(game),
    moves: game.moves,
    charges: game.charges,
    wormSign: game.wormSign,
    consecutiveSkips: { player: 0, ai: 0 },
    winner: game.winner,
    gameOverReason: game.phase === 'over' ? 'fleet-sunk' : null,
    events: game.events.map(mapGameEvent),
    matchRecord: game.phase === 'over' ? game.match : null,
    connection: 'connected',
    opponentConnected: true,
    graceEndsAt: null,
    turnDeadline: null,
  }
}

export type LocalMatchSessionOptions = {
  readonly playerShips: readonly PlacedShip[]
  readonly difficulty: Difficulty
  readonly seed: number
  readonly playerFaction?: FactionId
  readonly aiSeed?: number
}

/**
 * Single-player implementation of `MatchSession` backed by the pure `src/game` engine and `src/ai`.
 * Never exposes unsunk AI ships in `MatchSessionState.opponentBoard`.
 */
export class LocalMatchSession implements MatchSession {
  readonly mode = 'local' as const

  private game: GameState
  private snapshot: MatchSessionState
  private readonly difficulty: Difficulty
  private readonly aiRng: ReturnType<typeof createRng>
  private readonly listeners = new Set<MatchSessionListener>()
  private aiTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false

  constructor(options: LocalMatchSessionOptions) {
    this.game = newGame(options.playerShips, options.seed, {
      playerFaction: options.playerFaction,
    })
    this.difficulty = options.difficulty
    this.aiRng = createRng(options.aiSeed ?? randomSeed())
    this.snapshot = toSessionState(this.game)
  }

  getState(): MatchSessionState {
    return this.snapshot
  }

  subscribe(listener: MatchSessionListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  fire(coord: Coord): void {
    if (this.disposed) return
    if (this.game.phase !== 'player-turn') {
      this.emit({
        type: 'action-rejected',
        code: 'NOT_YOUR_TURN',
        message: 'Not your turn.',
      })
      return
    }
    const res = playerFire(this.game, coord)
    if (!res.ok) {
      const { code, message } = mapInvalidReason(res.reason)
      this.emit({ type: 'action-rejected', code, message })
      return
    }
    this.applyStep(res.state, res.events)
  }

  firePower(target: PowerTarget): void {
    if (this.disposed) return
    if (this.game.phase !== 'player-turn') {
      this.emit({
        type: 'action-rejected',
        code: 'NOT_YOUR_TURN',
        message: 'Not your turn.',
      })
      return
    }
    const res = playerPower(this.game, target)
    if (!res.ok) {
      const { code, message } = mapInvalidReason(res.reason)
      this.emit({ type: 'action-rejected', code, message })
      return
    }
    this.applyStep(res.state, res.events)
  }

  /**
   * Called by the UI layer once queued animations have settled during the AI's turn.
   * Schedules the AI reply after the standard short pause so projectiles never overlap.
   */
  scheduleAiTurn(reducedMotion: boolean): void {
    if (this.disposed || this.game.phase !== 'ai-turn' || this.aiTimer !== null) return
    const delay = reducedMotion ? LOCAL_REDUCED_AI_DELAY_MS : LOCAL_AI_DELAY_MS
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null
      this.stepAiNow()
    }, delay)
  }

  /** Cancels any pending AI turn timer (e.g. if new animations start or on unmount). */
  cancelAiTurn(): void {
    if (this.aiTimer !== null) {
      clearTimeout(this.aiTimer)
      this.aiTimer = null
    }
  }

  /** Executes the AI turn immediately if it is currently the AI's turn (useful in tests). */
  stepAiNow(): void {
    if (this.disposed || this.game.phase !== 'ai-turn') return
    const move = chooseAiMove(this.game, 'ai', this.difficulty, this.aiRng)
    const res = playMove(
      this.game,
      'ai',
      move.kind === 'shot' ? shotMove(move.coord) : powerMove(move.target),
    )
    if (!res.ok) throw new Error(`AI made an illegal move: ${res.reason}`)
    this.applyStep(res.state, res.events)
  }

  leave(): void {
    this.cancelAiTurn()
  }

  requestRematch(): void {
    // Local rematch is handled by the App screen flow (Play again -> Placement).
  }

  dispose(): void {
    this.disposed = true
    this.cancelAiTurn()
    this.listeners.clear()
  }

  private applyStep(nextGame: GameState, rawEvents: readonly GameEvent[]): void {
    this.game = nextGame
    this.snapshot = toSessionState(nextGame)
    const events = rawEvents.map(mapGameEvent)
    this.emit({
      type: 'battle-events',
      events,
      state: this.snapshot,
    })
    if (nextGame.phase === 'over' && nextGame.winner) {
      this.emit({
        type: 'game-over',
        winner: nextGame.winner,
        reason: 'fleet-sunk',
        record: nextGame.match,
        state: this.snapshot,
      })
    }
  }

  private emit(event: MatchSessionEvent): void {
    for (const listener of this.listeners) {
      listener(event)
    }
  }
}
