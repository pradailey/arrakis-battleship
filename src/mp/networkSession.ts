import type { Coord, PlacedShip, PowerTarget } from '../game'
import type {
  ClientMessage,
  GameOverPayload,
  RoomCode,
  Seat,
  SeatFactions,
  ServerMessage,
  SessionToken,
} from '../shared/protocol'
import type {
  ConnectionStatus,
  MatchSession,
  MatchSessionEvent,
  MatchSessionListener,
  MatchSessionState,
} from '../shared/session'
import {
  applyBattleEventsToBoards,
  createEmptyOpponentBoard,
  createOwnBoard,
  mapBattleStateMeta,
  mapFactions,
  mapGameOverToMatchRecord,
  mapOpponentBoard,
  mapOwnBoard,
  mapPublicBattleEvent,
  mapTurnToPhase,
  mapWinner,
  seatToSide,
} from './protocolMapper'

type StateSyncMessage = Extract<ServerMessage, { type: 'state-sync' }>

export type NetworkMatchInit = {
  readonly roomCode: RoomCode
  readonly seat: Seat
  readonly sessionToken: SessionToken
  readonly seed: number
  readonly rocks: readonly Coord[]
  readonly factions: SeatFactions
  readonly firstTurn: Seat
  readonly turnDeadline: number | null
  readonly ownShips: readonly PlacedShip[]
  readonly fleetSize?: number
  readonly send: (msg: ClientMessage) => boolean
  readonly nextSeq: () => number
  readonly onDispose?: () => void
}

/**
 * Networked multiplayer implementation of `MatchSession`.
 * Speaks `src/shared/protocol.ts` via an injected `send` callback and `handleServerMessage`,
 * keeping transport/reconnect concerns decoupled so F28 can extend reconnect cleanly.
 */
export class NetworkMatchSession implements MatchSession {
  readonly mode = 'network' as const
  readonly roomCode: RoomCode
  readonly seat: Seat
  readonly sessionToken: SessionToken

  private state: MatchSessionState
  private readonly send: (msg: ClientMessage) => boolean
  private readonly nextSeq: () => number
  private readonly onDispose?: () => void
  private readonly listeners = new Set<MatchSessionListener>()
  private lastEventId = 0
  private pendingActionSeq: number | null = null
  private disposed = false

  constructor(init: NetworkMatchInit) {
    this.roomCode = init.roomCode
    this.seat = init.seat
    this.sessionToken = init.sessionToken
    this.send = init.send
    this.nextSeq = init.nextSeq
    this.onDispose = init.onDispose

    this.state = {
      mode: 'network',
      phase: mapTurnToPhase(init.firstTurn, init.seat),
      round: 1,
      seed: init.seed,
      factions: mapFactions(init.factions, init.seat),
      ownBoard: createOwnBoard(init.ownShips, init.rocks),
      opponentBoard: createEmptyOpponentBoard(init.rocks, init.fleetSize ?? init.ownShips.length),
      moves: { player: 0, ai: 0 },
      charges: { player: 0, ai: 0 },
      wormSign: { player: null, ai: null },
      consecutiveSkips: { player: 0, ai: 0 },
      winner: null,
      gameOverReason: null,
      events: [],
      matchRecord: null,
      connection: 'connected',
      opponentConnected: true,
      roomClosedReason: null,
      graceEndsAt: null,
      turnDeadline: init.turnDeadline,
    }
  }

  /**
   * Reconstructs a `NetworkMatchSession` directly from a server `state-sync` message
   * (used when restoring a battle or finished match after a page reload).
   */
  static fromStateSync(
    sync: StateSyncMessage,
    opts: {
      readonly sessionToken: SessionToken
      readonly send: (msg: ClientMessage) => boolean
      readonly nextSeq: () => number
      readonly onDispose?: () => void
    },
  ): NetworkMatchSession | null {
    if (!sync.factions.host || !sync.factions.guest || sync.seed === null || !sync.ownBoard) {
      return null
    }
    const firstTurn: Seat = sync.firstTurn ?? sync.battle?.turn ?? 'host'
    const session = new NetworkMatchSession({
      roomCode: sync.roomCode,
      seat: sync.seat,
      sessionToken: opts.sessionToken,
      seed: sync.seed,
      rocks: sync.rocks,
      factions: { host: sync.factions.host, guest: sync.factions.guest },
      firstTurn,
      turnDeadline: sync.battle?.turnDeadline ?? null,
      ownShips: sync.ownBoard.ships,
      fleetSize: sync.opponentBoard?.fleetSize ?? sync.ownBoard.ships.length,
      send: opts.send,
      nextSeq: opts.nextSeq,
      onDispose: opts.onDispose,
    })
    session.handleServerMessage(sync)
    return session
  }

  getState(): MatchSessionState {
    return this.state
  }

  getLastEventId(): number {
    return this.lastEventId
  }

  subscribe(listener: MatchSessionListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  fire(coord: Coord): void {
    if (this.disposed) return
    if (this.state.connection !== 'connected') {
      this.emit({
        type: 'action-rejected',
        code: 'INTERNAL_ERROR',
        message: 'Reconnecting to the multiplayer server.',
      })
      return
    }
    if (this.state.phase !== 'player-turn') {
      this.emit({
        type: 'action-rejected',
        code: 'NOT_YOUR_TURN',
        message: 'Wait for your turn before firing.',
      })
      return
    }
    if (this.pendingActionSeq !== null) return
    const seq = this.nextSeq()
    const sent = this.send({ type: 'fire', seq, coord })
    if (!sent) {
      this.emit({
        type: 'action-rejected',
        code: 'INTERNAL_ERROR',
        message: 'Not connected to the multiplayer server.',
      })
      return
    }
    this.pendingActionSeq = seq
  }

  firePower(target: PowerTarget): void {
    if (this.disposed) return
    if (this.state.connection !== 'connected') {
      this.emit({
        type: 'action-rejected',
        code: 'INTERNAL_ERROR',
        message: 'Reconnecting to the multiplayer server.',
      })
      return
    }
    if (this.state.phase !== 'player-turn') {
      this.emit({
        type: 'action-rejected',
        code: 'NOT_YOUR_TURN',
        message: 'Wait for your turn before firing.',
      })
      return
    }
    if (this.pendingActionSeq !== null) return
    const seq = this.nextSeq()
    const sent = this.send({ type: 'fire-power', seq, target })
    if (!sent) {
      this.emit({
        type: 'action-rejected',
        code: 'INTERNAL_ERROR',
        message: 'Not connected to the multiplayer server.',
      })
      return
    }
    this.pendingActionSeq = seq
  }

  leave(): void {
    if (this.disposed) return
    this.send({ type: 'leave', seq: this.nextSeq() })
  }

  requestRematch(): void {
    if (this.disposed) return
    this.send({ type: 'rematch', seq: this.nextSeq() })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.listeners.clear()
    this.onDispose?.()
  }

  /** Updates the transport connection status (called by room client / reconnect layer). */
  setConnectionStatus(status: ConnectionStatus): void {
    if (this.disposed || this.state.connection === status) return
    if (status !== 'connected') {
      this.pendingActionSeq = null
    }
    this.state = { ...this.state, connection: status }
    this.emit({ type: 'connection-change', status })
    this.emit({ type: 'state-change', state: this.state })
  }

  /** Processes a validated `ServerMessage` from the room transport. */
  handleServerMessage(msg: ServerMessage): void {
    if (this.disposed) return
    switch (msg.type) {
      case 'battle-events': {
        if (msg.eventId <= this.lastEventId) return
        this.lastEventId = msg.eventId
        if (msg.seq !== undefined && msg.seq === this.pendingActionSeq) {
          this.pendingActionSeq = null
        } else if (msg.actor === this.seat) {
          this.pendingActionSeq = null
        }
        const mapped = msg.events.map((ev) => mapPublicBattleEvent(ev, this.seat))
        const boards = applyBattleEventsToBoards(
          this.state.ownBoard,
          this.state.opponentBoard,
          mapped,
        )
        const meta = mapBattleStateMeta(msg.state, this.seat)
        this.state = {
          ...this.state,
          ...meta,
          ownBoard: boards.ownBoard,
          opponentBoard: boards.opponentBoard,
          events: [...this.state.events, ...mapped],
        }
        this.emit({
          type: 'battle-events',
          events: mapped,
          state: this.state,
        })
        return
      }
      case 'game-over': {
        this.pendingActionSeq = null
        this.applyGameOver(msg)
        return
      }
      case 'error': {
        if (msg.seq !== undefined && msg.seq === this.pendingActionSeq) {
          this.pendingActionSeq = null
        }
        this.emit({
          type: 'action-rejected',
          code: msg.code,
          message: msg.message,
        })
        return
      }
      case 'opponent-disconnected': {
        this.state = {
          ...this.state,
          opponentConnected: false,
          graceEndsAt: msg.graceEndsAt,
        }
        this.emit({
          type: 'opponent-presence',
          connected: false,
          graceEndsAt: msg.graceEndsAt,
        })
        this.emit({ type: 'state-change', state: this.state })
        return
      }
      case 'opponent-reconnected': {
        this.state = {
          ...this.state,
          opponentConnected: true,
          graceEndsAt: null,
        }
        this.emit({
          type: 'opponent-presence',
          connected: true,
          graceEndsAt: null,
        })
        this.emit({ type: 'state-change', state: this.state })
        return
      }
      case 'rematch-requested': {
        this.emit({
          type: 'rematch-requested',
          by: seatToSide(msg.by, this.seat),
        })
        return
      }
      case 'rematch-started': {
        this.emit({
          type: 'rematch-started',
          phase: msg.phase,
        })
        return
      }
      case 'room-closed': {
        this.pendingActionSeq = null
        this.state = {
          ...this.state,
          connection: 'disconnected',
          opponentConnected: false,
          roomClosedReason: msg.reason,
          graceEndsAt: null,
        }
        this.emit({
          type: 'opponent-presence',
          connected: false,
          graceEndsAt: null,
        })
        this.emit({ type: 'connection-change', status: 'disconnected' })
        this.emit({ type: 'state-change', state: this.state })
        return
      }
      case 'state-sync': {
        this.pendingActionSeq = null
        this.lastEventId = Math.max(this.lastEventId, msg.eventId)
        const ownBoard = msg.ownBoard ? mapOwnBoard(msg.ownBoard, msg.rocks) : this.state.ownBoard
        const opponentBoard = msg.opponentBoard
          ? mapOpponentBoard(msg.opponentBoard, msg.rocks)
          : this.state.opponentBoard
        const meta = msg.battle ? mapBattleStateMeta(msg.battle, this.seat) : null
        const factions =
          msg.factions.host && msg.factions.guest
            ? mapFactions({ host: msg.factions.host, guest: msg.factions.guest }, this.seat)
            : this.state.factions
        this.state = {
          ...this.state,
          ...(meta ?? {}),
          factions,
          seed: msg.seed ?? this.state.seed,
          ownBoard,
          opponentBoard,
          connection: 'connected',
          opponentConnected: msg.opponentConnected,
          graceEndsAt: msg.graceEndsAt,
        }
        if (msg.gameOver) {
          this.applyGameOver(msg.gameOver)
        } else {
          this.emit({ type: 'state-change', state: this.state })
        }
        return
      }
      default:
        return
    }
  }

  private applyGameOver(payload: GameOverPayload): void {
    const winner = mapWinner(payload.winner, this.seat)
    const record = mapGameOverToMatchRecord(payload, this.seat)
    const gameOverEvent = {
      type: 'game-over' as const,
      winner,
      reason: payload.reason,
    }
    const alreadyEnded = this.state.phase === 'over' && this.state.matchRecord !== null
    this.state = {
      ...this.state,
      phase: 'over',
      winner,
      gameOverReason: payload.reason,
      matchRecord: record,
      turnDeadline: null,
      events: alreadyEnded ? this.state.events : [...this.state.events, gameOverEvent],
    }
    if (!alreadyEnded) {
      this.emit({
        type: 'battle-events',
        events: [gameOverEvent],
        state: this.state,
      })
    }
    this.emit({
      type: 'game-over',
      winner,
      reason: payload.reason,
      record,
      state: this.state,
    })
  }

  private emit(event: MatchSessionEvent): void {
    for (const listener of this.listeners) {
      listener(event)
    }
  }
}
