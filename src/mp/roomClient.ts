import type { Coord, PlacedShip } from '../game'
import type { FactionId } from '../game/faction'
import { browserStorage } from '../hooks/settingsStore'
import { MP_SOCKET_PATH, PROTOCOL_VERSION } from '../shared/protocol'
import type {
  ClientMessage,
  ErrorCode,
  RoomClosedReason,
  RoomCode,
  Seat,
  SeatFactionsPartial,
  SeatFlags,
  ServerMessage,
  SessionToken,
} from '../shared/protocol'
import type { ConnectionStatus } from '../shared/session'
import { computeClockOffsetMs } from './clockSync'
import { NetworkMatchSession } from './networkSession'
import { errorMessageForCode, normalizeRoomCode, validateRoomCode } from './roomCode'
import type { SessionStorageLike } from './sessionStore'
import { clearRoomSession, saveRoomSession } from './sessionStore'
import type { SocketFactory } from './transport'
import { MpTransport } from './transport'

export type RoomStage =
  'idle' | 'connecting' | 'waiting' | 'faction' | 'placement' | 'battle' | 'error'

export type RoomState = {
  readonly stage: RoomStage
  readonly roomCode: RoomCode | null
  readonly seat: Seat | null
  readonly sessionToken: SessionToken | null
  readonly expiresAt: number | null
  readonly factions: SeatFactionsPartial
  readonly seed: number | null
  readonly rocks: readonly Coord[]
  readonly ready: SeatFlags
  readonly fleetAccepted: boolean
  readonly submittingFleet: boolean
  readonly ownShips: readonly PlacedShip[]
  readonly firstTurn: Seat | null
  readonly connection: ConnectionStatus
  readonly opponentConnected: boolean
  readonly graceEndsAt: number | null
  readonly clockOffsetMs: number
  readonly errorCode: ErrorCode | 'CONNECTION_FAILED' | 'ROOM_EXPIRED' | 'ROOM_CLOSED' | null
  readonly errorMessage: string | null
  readonly announcement: string | null
  readonly session: NetworkMatchSession | null
}

export const INITIAL_ROOM_STATE: RoomState = {
  stage: 'idle',
  roomCode: null,
  seat: null,
  sessionToken: null,
  expiresAt: null,
  factions: { host: null, guest: null },
  seed: null,
  rocks: [],
  ready: { host: false, guest: false },
  fleetAccepted: false,
  submittingFleet: false,
  ownShips: [],
  firstTurn: null,
  connection: 'disconnected',
  opponentConnected: false,
  graceEndsAt: null,
  clockOffsetMs: 0,
  errorCode: null,
  errorMessage: null,
  announcement: null,
  session: null,
}

export type RoomClientOptions = {
  readonly socketFactory?: SocketFactory
  /** Path used when opening a socket to create a room (default `/ws`). */
  readonly createPath?: string
  /** Path builder for joining or reconnecting to a room (default `/ws/<CODE>`). */
  readonly joinPath?: (roomCode: RoomCode) => string
  /** Storage for persisting room-scoped session tokens (defaults to browser localStorage). */
  readonly storage?: SessionStorageLike | undefined
  /** Initial reconnect backoff delay in ms (default 500). */
  readonly backoffBaseMs?: number
  /** Maximum reconnect backoff delay in ms (default 10000). */
  readonly backoffMaxMs?: number
  /** Interval for periodic ping/pong clock sync in ms (default 15000; 0 disables). */
  readonly pingIntervalMs?: number
  /** Clock function (injectable for deterministic tests). */
  readonly now?: () => number
}

export type RoomListener = (state: RoomState) => void

/** Server application close codes that are terminal and should not trigger auto-reconnect. */
const TERMINAL_CLOSE_CODES = new Set([4003, 4004, 4009, 4010, 4011, 4029])

function messageForRoomClosed(reason: RoomClosedReason): string {
  switch (reason) {
    case 'opponent-left':
      return 'Opponent left the match.'
    case 'opponent-disconnected':
      return 'Opponent disconnected and did not return.'
    case 'expired':
      return 'This room has expired.'
  }
}

/**
 * Manages the multiplayer room lifecycle: Create/Join -> Waiting -> Faction -> Placement -> Battle
 * (via `NetworkMatchSession`) -> Rematch -> Leave, plus automatic reconnect with exponential
 * backoff, localStorage session-token persistence, and ping/pong server clock sync.
 */
export class MpRoomClient {
  private readonly transport: MpTransport
  private readonly createPath: string
  private readonly joinPath: (roomCode: RoomCode) => string
  private readonly storage: SessionStorageLike | undefined
  private readonly backoffBaseMs: number
  private readonly backoffMaxMs: number
  private readonly pingIntervalMs: number
  private readonly now: () => number
  private readonly listeners = new Set<RoomListener>()

  private state: RoomState = INITIAL_ROOM_STATE
  private seq = 0
  private submittedShips: readonly PlacedShip[] = []
  private pendingReadyAfterFleet = false
  private intentionalClose = false
  private activeBaseUrl: string | null = null
  private reconnectAttempt = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private isAutoReconnecting = false

  constructor(options: RoomClientOptions = {}) {
    this.transport = new MpTransport(options.socketFactory)
    this.createPath = options.createPath ?? MP_SOCKET_PATH
    this.joinPath = options.joinPath ?? ((code) => `${MP_SOCKET_PATH}/${encodeURIComponent(code)}`)
    this.storage = options.storage !== undefined ? options.storage : browserStorage()
    this.backoffBaseMs = options.backoffBaseMs ?? 500
    this.backoffMaxMs = options.backoffMaxMs ?? 10_000
    this.pingIntervalMs = options.pingIntervalMs ?? 15_000
    this.now = options.now ?? (() => Date.now())
  }

  getState(): RoomState {
    return this.state
  }

  subscribe(listener: RoomListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private nextSeq = (): number => {
    this.seq += 1
    return this.seq
  }

  private sendMessage = (msg: ClientMessage): boolean => {
    return this.transport.send(msg)
  }

  private setState(patch: Partial<RoomState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) {
      listener(this.state)
    }
  }

  createRoom(baseUrl: string): void {
    this.resetConnection()
    this.activeBaseUrl = baseUrl
    this.setState({
      ...INITIAL_ROOM_STATE,
      stage: 'connecting',
      connection: 'reconnecting',
    })
    this.transport.setHandlers({
      onOpen: () => {
        this.setState({ connection: 'connected' })
        this.transport.send({
          type: 'create-room',
          protocolVersion: PROTOCOL_VERSION,
        })
      },
      onMessage: (msg) => this.handleMessage(msg),
      onError: () => this.handleSocketError(),
      onClose: (info) => this.handleSocketClose(info),
    })
    this.transport.connect(baseUrl, this.createPath)
  }

  joinRoom(baseUrl: string, rawCode: string): boolean {
    const check = validateRoomCode(rawCode)
    if (!check.ok) {
      this.setState({
        errorCode: 'ROOM_NOT_FOUND',
        errorMessage: check.error,
      })
      return false
    }
    const code = check.code
    this.resetConnection()
    this.activeBaseUrl = baseUrl
    this.setState({
      ...INITIAL_ROOM_STATE,
      stage: 'connecting',
      roomCode: code,
      connection: 'reconnecting',
    })
    this.transport.setHandlers({
      onOpen: () => {
        this.setState({ connection: 'connected' })
        this.transport.send({
          type: 'join-room',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: code,
        })
      },
      onMessage: (msg) => this.handleMessage(msg),
      onError: () => this.handleSocketError(),
      onClose: (info) => this.handleSocketClose(info),
    })
    this.transport.connect(baseUrl, this.joinPath(code))
    return true
  }

  /**
   * Reconnects to an existing room using a persisted session token (e.g. after a page reload).
   */
  reconnectRoom(baseUrl: string, rawCode: string, sessionToken: SessionToken): boolean {
    const check = validateRoomCode(rawCode)
    if (!check.ok) return false
    const code = check.code
    this.resetConnection()
    this.activeBaseUrl = baseUrl
    this.isAutoReconnecting = true
    this.setState({
      ...INITIAL_ROOM_STATE,
      stage: 'connecting',
      roomCode: code,
      sessionToken,
      connection: 'reconnecting',
    })
    this.openReconnectSocket(baseUrl, code, sessionToken)
    return true
  }

  selectFaction(faction: FactionId): void {
    if (this.state.stage !== 'faction' || this.state.connection !== 'connected') return
    this.transport.send({
      type: 'select-faction',
      seq: this.nextSeq(),
      faction,
    })
  }

  submitFleetAndReady(ships: readonly PlacedShip[]): void {
    if (this.state.stage !== 'placement' || this.state.connection !== 'connected') return
    if (this.state.submittingFleet) return
    if (this.state.seat && this.state.ready[this.state.seat]) return
    this.submittedShips = [...ships]
    this.pendingReadyAfterFleet = true
    this.setState({
      submittingFleet: true,
      ownShips: [...ships],
      errorCode: null,
      errorMessage: null,
    })
    const sent = this.transport.send({
      type: 'place-fleet',
      seq: this.nextSeq(),
      ships: [...ships],
    })
    if (!sent) {
      this.pendingReadyAfterFleet = false
      this.setState({ submittingFleet: false })
    }
  }

  cancelReady(): void {
    if (this.state.stage !== 'placement' || this.state.connection !== 'connected') return
    this.pendingReadyAfterFleet = false
    this.setState({ submittingFleet: false })
    this.transport.send({
      type: 'ready',
      seq: this.nextSeq(),
      ready: false,
    })
  }

  leaveRoom(): void {
    const code = this.state.roomCode
    if (this.transport.isOpen) {
      this.transport.send({ type: 'leave', seq: this.nextSeq() })
    }
    clearRoomSession(this.storage, code)
    this.resetConnection()
    this.setState(INITIAL_ROOM_STATE)
  }

  dispose(): void {
    this.resetConnection()
    this.listeners.clear()
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer)
      this.pingTimer = null
    }
  }

  private startPinging(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer)
      this.pingTimer = null
    }
    if (this.pingIntervalMs <= 0) return
    this.sendPing()
    this.pingTimer = setInterval(() => {
      this.sendPing()
    }, this.pingIntervalMs)
  }

  private sendPing(): void {
    if (!this.transport.isOpen) return
    this.transport.send({ type: 'ping', ts: this.now() })
  }

  private resetConnection(): void {
    this.intentionalClose = true
    this.clearTimers()
    this.state.session?.dispose()
    this.transport.close()
    this.seq = 0
    this.submittedShips = []
    this.pendingReadyAfterFleet = false
    this.activeBaseUrl = null
    this.reconnectAttempt = 0
    this.isAutoReconnecting = false
    this.intentionalClose = false
  }

  private canAutoReconnect(closeCode?: number): boolean {
    if (closeCode !== undefined && TERMINAL_CLOSE_CODES.has(closeCode)) return false
    if (!this.activeBaseUrl || !this.state.roomCode || !this.state.sessionToken) return false
    if (this.state.stage === 'idle' || this.state.stage === 'error') return false
    if (this.state.stage === 'connecting' && !this.isAutoReconnecting) return false
    if (this.state.session?.getState().phase === 'over') return false
    return true
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return
    const baseUrl = this.activeBaseUrl
    const roomCode = this.state.roomCode
    const sessionToken = this.state.sessionToken
    if (!baseUrl || !roomCode || !sessionToken) return

    const delay = Math.min(this.backoffMaxMs, this.backoffBaseMs * 2 ** this.reconnectAttempt)
    this.reconnectAttempt += 1
    this.isAutoReconnecting = true
    this.pendingReadyAfterFleet = false
    if (this.state.session) {
      this.state.session.setConnectionStatus('reconnecting')
    }
    this.setState({
      connection: 'reconnecting',
      submittingFleet: false,
      announcement: 'Connection lost. Reconnecting…',
    })

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (
        this.intentionalClose ||
        !this.activeBaseUrl ||
        !this.state.roomCode ||
        !this.state.sessionToken
      ) {
        return
      }
      this.openReconnectSocket(baseUrl, roomCode, sessionToken)
    }, delay)
  }

  private openReconnectSocket(
    baseUrl: string,
    roomCode: RoomCode,
    sessionToken: SessionToken,
  ): void {
    this.transport.setHandlers({
      onOpen: () => {
        const lastEventId = this.state.session?.getLastEventId() ?? 0
        this.transport.send({
          type: 'reconnect',
          protocolVersion: PROTOCOL_VERSION,
          roomCode,
          sessionToken,
          ...(lastEventId > 0 ? { lastEventId } : {}),
        })
      },
      onMessage: (msg) => this.handleMessage(msg),
      onError: () => this.handleSocketError(),
      onClose: (info) => this.handleSocketClose(info),
    })
    this.transport.connect(baseUrl, this.joinPath(roomCode))
  }

  private handleSocketError(): void {
    if (this.intentionalClose) return
    if (this.canAutoReconnect()) {
      this.scheduleReconnect()
      return
    }
    if (this.state.stage === 'battle' && this.state.session) {
      this.state.session.setConnectionStatus('disconnected')
      this.setState({ connection: 'disconnected' })
      return
    }
    if (this.state.stage !== 'idle' && this.state.stage !== 'error') {
      this.setState({
        stage: 'error',
        connection: 'disconnected',
        submittingFleet: false,
        errorCode: 'CONNECTION_FAILED',
        errorMessage: errorMessageForCode('CONNECTION_FAILED'),
      })
    }
  }

  private handleSocketClose(info: { code?: number; reason?: string }): void {
    if (this.intentionalClose) return
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer)
      this.pingTimer = null
    }
    if (this.canAutoReconnect(info.code)) {
      this.scheduleReconnect()
      return
    }
    if (this.state.stage === 'battle' && this.state.session) {
      this.state.session.setConnectionStatus('disconnected')
      this.setState({ connection: 'disconnected' })
      return
    }
    if (this.state.stage === 'connecting') {
      this.setState({
        stage: 'error',
        connection: 'disconnected',
        submittingFleet: false,
        errorCode: 'CONNECTION_FAILED',
        errorMessage: errorMessageForCode('CONNECTION_FAILED'),
      })
    } else if (this.state.stage !== 'idle' && this.state.stage !== 'error') {
      this.setState({
        connection: 'disconnected',
        submittingFleet: false,
        errorCode: 'CONNECTION_FAILED',
        errorMessage: errorMessageForCode('CONNECTION_FAILED'),
      })
    }
  }

  private handleMessage(msg: ServerMessage): void {
    if (msg.type === 'pong') {
      const offset = computeClockOffsetMs(msg.ts, msg.serverTime, this.now())
      this.setState({ clockOffsetMs: offset })
      return
    }

    if (msg.type === 'room-closed') {
      const code = this.state.roomCode
      clearRoomSession(this.storage, code)
      this.intentionalClose = true
      this.clearTimers()
      this.transport.close()
      this.pendingReadyAfterFleet = false
      this.isAutoReconnecting = false
      const message = messageForRoomClosed(msg.reason)
      this.intentionalClose = false
      if (this.state.stage === 'battle' && this.state.session?.getState().phase === 'over') {
        this.state.session.handleServerMessage(msg)
        this.setState({
          connection: 'disconnected',
          opponentConnected: false,
          graceEndsAt: null,
          submittingFleet: false,
          announcement: message,
        })
        return
      }
      this.state.session?.dispose()
      const errorCode = msg.reason === 'expired' ? 'ROOM_EXPIRED' : 'ROOM_CLOSED'
      this.setState({
        stage: 'error',
        connection: 'disconnected',
        opponentConnected: false,
        graceEndsAt: null,
        submittingFleet: false,
        session: null,
        errorCode,
        errorMessage: message,
        announcement: message,
      })
      return
    }

    if (msg.type === 'state-sync') {
      this.handleStateSync(msg)
      return
    }

    if (this.state.stage === 'battle' && this.state.session) {
      if (msg.type === 'rematch-started') {
        this.state.session.handleServerMessage(msg)
        this.state.session.dispose()
        this.submittedShips = []
        this.pendingReadyAfterFleet = false
        this.setState({
          stage: msg.phase,
          session: null,
          ready: { host: false, guest: false },
          fleetAccepted: false,
          submittingFleet: false,
          ownShips: [],
          firstTurn: null,
          ...(msg.phase === 'faction' ? { factions: { host: null, guest: null } } : {}),
        })
        return
      }
      if (msg.type === 'placement-start') {
        this.state.session.dispose()
        this.submittedShips = []
        this.pendingReadyAfterFleet = false
        this.setState({
          stage: 'placement',
          session: null,
          seed: msg.seed,
          rocks: msg.rocks,
          factions: msg.factions,
          ready: { host: false, guest: false },
          fleetAccepted: false,
          submittingFleet: false,
          ownShips: [],
          firstTurn: null,
        })
        return
      }
      if (msg.type === 'opponent-disconnected') {
        this.setState({
          opponentConnected: false,
          graceEndsAt: msg.graceEndsAt,
          announcement: 'Opponent disconnected, waiting up to 60 seconds.',
        })
      } else if (msg.type === 'opponent-reconnected') {
        this.setState({
          opponentConnected: true,
          graceEndsAt: null,
          announcement: 'Opponent reconnected',
        })
      }
      this.state.session.handleServerMessage(msg)
      return
    }

    switch (msg.type) {
      case 'room-created':
        saveRoomSession(
          this.storage,
          { roomCode: msg.roomCode, seat: msg.seat, sessionToken: msg.sessionToken },
          this.now(),
        )
        this.reconnectAttempt = 0
        this.isAutoReconnecting = false
        this.startPinging()
        this.setState({
          stage: 'waiting',
          roomCode: msg.roomCode,
          seat: msg.seat,
          sessionToken: msg.sessionToken,
          expiresAt: msg.expiresAt,
          connection: 'connected',
          opponentConnected: false,
          graceEndsAt: null,
          errorCode: null,
          errorMessage: null,
        })
        return

      case 'room-joined':
        saveRoomSession(
          this.storage,
          { roomCode: msg.roomCode, seat: msg.seat, sessionToken: msg.sessionToken },
          this.now(),
        )
        this.reconnectAttempt = 0
        this.isAutoReconnecting = false
        this.startPinging()
        this.setState({
          stage: 'faction',
          roomCode: msg.roomCode,
          seat: msg.seat,
          sessionToken: msg.sessionToken,
          connection: 'connected',
          opponentConnected: true,
          graceEndsAt: null,
          errorCode: null,
          errorMessage: null,
          announcement: 'Opponent joined',
        })
        return

      case 'opponent-joined':
        this.setState({
          stage: 'faction',
          opponentConnected: true,
          graceEndsAt: null,
          errorCode: null,
          errorMessage: null,
          announcement: 'Opponent joined',
        })
        return

      case 'faction-selected':
        this.setState({
          factions: msg.factions,
          errorCode: null,
          errorMessage: null,
        })
        return

      case 'placement-start':
        this.setState({
          stage: 'placement',
          seed: msg.seed,
          rocks: msg.rocks,
          factions: msg.factions,
          ready: { host: false, guest: false },
          fleetAccepted: false,
          submittingFleet: false,
          ownShips: [],
          errorCode: null,
          errorMessage: null,
        })
        return

      case 'fleet-accepted':
        this.setState({ fleetAccepted: true, errorCode: null, errorMessage: null })
        if (this.pendingReadyAfterFleet) {
          this.pendingReadyAfterFleet = false
          const sent = this.transport.send({
            type: 'ready',
            seq: this.nextSeq(),
            ready: true,
          })
          if (!sent) {
            this.setState({ submittingFleet: false })
          }
        }
        return

      case 'player-ready':
        this.setState({
          ready: {
            ...this.state.ready,
            [msg.seat]: msg.ready,
          },
          ...(msg.seat === this.state.seat ? { submittingFleet: false } : {}),
        })
        return

      case 'match-start': {
        if (!this.state.roomCode || !this.state.seat || !this.state.sessionToken) return
        const session = new NetworkMatchSession({
          roomCode: this.state.roomCode,
          seat: this.state.seat,
          sessionToken: this.state.sessionToken,
          seed: msg.seed,
          rocks: msg.rocks,
          factions: msg.factions,
          firstTurn: msg.firstTurn,
          turnDeadline: msg.turnDeadline,
          ownShips: this.submittedShips,
          send: this.sendMessage,
          nextSeq: this.nextSeq,
        })
        this.setState({
          stage: 'battle',
          seed: msg.seed,
          rocks: msg.rocks,
          factions: msg.factions,
          firstTurn: msg.firstTurn,
          submittingFleet: false,
          session,
          errorCode: null,
          errorMessage: null,
        })
        return
      }

      case 'opponent-disconnected':
        this.setState({
          opponentConnected: false,
          graceEndsAt: msg.graceEndsAt,
          announcement: 'Opponent disconnected, waiting up to 60 seconds.',
        })
        return

      case 'opponent-reconnected':
        this.setState({
          opponentConnected: true,
          graceEndsAt: null,
          announcement: 'Opponent reconnected',
        })
        return

      case 'error': {
        const isExpired = msg.code === 'ROOM_NOT_FOUND' && /expir/i.test(msg.message)
        const errorCode = isExpired ? 'ROOM_EXPIRED' : msg.code
        const errorMessage = errorMessageForCode(errorCode, msg.message)
        if (msg.code === 'ROOM_NOT_FOUND' || msg.code === 'INVALID_SESSION_TOKEN') {
          clearRoomSession(this.storage, this.state.roomCode)
          this.isAutoReconnecting = false
          this.clearTimers()
        }
        if (this.state.stage === 'connecting') {
          this.setState({
            stage: 'error',
            connection: 'disconnected',
            submittingFleet: false,
            errorCode,
            errorMessage,
          })
        } else {
          this.pendingReadyAfterFleet = false
          this.setState({
            submittingFleet: false,
            errorCode,
            errorMessage,
          })
        }
        return
      }

      default:
        return
    }
  }

  private handleStateSync(msg: Extract<ServerMessage, { type: 'state-sync' }>): void {
    const roomCode = normalizeRoomCode(msg.roomCode)
    this.reconnectAttempt = 0
    this.isAutoReconnecting = false
    this.pendingReadyAfterFleet = false
    this.seq = Math.max(this.seq, msg.lastAckSeq)
    if (this.state.sessionToken) {
      saveRoomSession(
        this.storage,
        { roomCode, seat: msg.seat, sessionToken: this.state.sessionToken },
        this.now(),
      )
    }
    this.startPinging()

    if (msg.ownBoard?.ships) {
      this.submittedShips = [...msg.ownBoard.ships]
    }

    if (msg.phase === 'battle' || msg.phase === 'finished') {
      let session = this.state.session
      if (session) {
        session.handleServerMessage(msg)
      } else if (this.state.sessionToken) {
        session = NetworkMatchSession.fromStateSync(msg, {
          sessionToken: this.state.sessionToken,
          send: this.sendMessage,
          nextSeq: this.nextSeq,
        })
      }
      this.setState({
        stage: session ? 'battle' : 'error',
        roomCode,
        seat: msg.seat,
        factions: msg.factions,
        ready: msg.ready,
        seed: msg.seed,
        rocks: msg.rocks,
        firstTurn: msg.firstTurn,
        ownShips: msg.ownBoard?.ships ?? this.submittedShips,
        submittingFleet: false,
        opponentConnected: msg.opponentConnected,
        graceEndsAt: msg.graceEndsAt,
        connection: 'connected',
        session,
        errorCode: session ? null : 'INTERNAL_ERROR',
        errorMessage: session ? null : 'Could not restore match state from server.',
        announcement: 'Reconnected to match',
      })
      return
    }

    // Waiting, faction, or placement phase.
    if (this.state.session) {
      this.state.session.dispose()
    }
    this.setState({
      stage: msg.phase,
      roomCode,
      seat: msg.seat,
      factions: msg.factions,
      ready: msg.ready,
      seed: msg.seed,
      rocks: msg.rocks,
      firstTurn: msg.firstTurn,
      ownShips: msg.ownBoard?.ships ?? this.submittedShips,
      fleetAccepted: Boolean(msg.ownBoard?.ships?.length),
      submittingFleet: false,
      opponentConnected: msg.opponentConnected,
      graceEndsAt: msg.graceEndsAt,
      connection: 'connected',
      session: null,
      errorCode: null,
      errorMessage: null,
      announcement: 'Reconnected to room',
    })
  }
}
