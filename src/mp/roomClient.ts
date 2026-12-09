import type { Coord, PlacedShip } from '../game'
import type { FactionId } from '../game/faction'
import { MP_SOCKET_PATH, PROTOCOL_VERSION } from '../shared/protocol'
import type {
  ClientMessage,
  ErrorCode,
  RoomCode,
  Seat,
  SeatFactionsPartial,
  SeatFlags,
  ServerMessage,
  SessionToken,
} from '../shared/protocol'
import type { ConnectionStatus } from '../shared/session'
import { NetworkMatchSession } from './networkSession'
import { errorMessageForCode, normalizeRoomCode, validateRoomCode } from './roomCode'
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
  readonly firstTurn: Seat | null
  readonly connection: ConnectionStatus
  readonly opponentConnected: boolean
  readonly errorCode: ErrorCode | 'CONNECTION_FAILED' | 'ROOM_EXPIRED' | null
  readonly errorMessage: string | null
  readonly announcement: string | null
  readonly session: NetworkMatchSession | null
}

const INITIAL_ROOM_STATE: RoomState = {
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
  firstTurn: null,
  connection: 'disconnected',
  opponentConnected: false,
  errorCode: null,
  errorMessage: null,
  announcement: null,
  session: null,
}

export type RoomClientOptions = {
  readonly socketFactory?: SocketFactory
  /** Path used when opening a socket to create a room (default `/ws`). */
  readonly createPath?: string
  /** Path builder for joining a room (default `/ws?room=CODE`). */
  readonly joinPath?: (roomCode: RoomCode) => string
}

export type RoomListener = (state: RoomState) => void

/**
 * Manages the multiplayer room lifecycle: Create/Join -> Waiting -> Faction -> Placement -> Battle
 * (via `NetworkMatchSession`) -> Rematch -> Leave.
 */
export class MpRoomClient {
  private readonly transport: MpTransport
  private readonly createPath: string
  private readonly joinPath: (roomCode: RoomCode) => string
  private readonly listeners = new Set<RoomListener>()
  private state: RoomState = INITIAL_ROOM_STATE
  private seq = 0
  private submittedShips: readonly PlacedShip[] = []
  private pendingReadyAfterFleet = false
  private intentionalClose = false

  constructor(options: RoomClientOptions = {}) {
    this.transport = new MpTransport(options.socketFactory)
    this.createPath = options.createPath ?? MP_SOCKET_PATH
    this.joinPath = options.joinPath ?? ((code) => `${MP_SOCKET_PATH}/${encodeURIComponent(code)}`)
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
      onError: () => this.handleSocketFailure(),
      onClose: () => this.handleSocketClose(),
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
      onError: () => this.handleSocketFailure(),
      onClose: () => this.handleSocketClose(),
    })
    this.transport.connect(baseUrl, this.joinPath(code))
    return true
  }

  selectFaction(faction: FactionId): void {
    if (this.state.stage !== 'faction') return
    this.transport.send({
      type: 'select-faction',
      seq: this.nextSeq(),
      faction,
    })
  }

  submitFleetAndReady(ships: readonly PlacedShip[]): void {
    if (this.state.stage !== 'placement') return
    this.submittedShips = [...ships]
    this.pendingReadyAfterFleet = true
    this.setState({ errorCode: null, errorMessage: null })
    this.transport.send({
      type: 'place-fleet',
      seq: this.nextSeq(),
      ships: [...ships],
    })
  }

  cancelReady(): void {
    if (this.state.stage !== 'placement') return
    this.pendingReadyAfterFleet = false
    this.transport.send({
      type: 'ready',
      seq: this.nextSeq(),
      ready: false,
    })
  }

  leaveRoom(): void {
    if (this.transport.isOpen) {
      this.transport.send({ type: 'leave', seq: this.nextSeq() })
    }
    this.resetConnection()
    this.setState(INITIAL_ROOM_STATE)
  }

  dispose(): void {
    this.resetConnection()
    this.listeners.clear()
  }

  private resetConnection(): void {
    this.intentionalClose = true
    this.state.session?.dispose()
    this.transport.close()
    this.seq = 0
    this.submittedShips = []
    this.pendingReadyAfterFleet = false
    this.intentionalClose = false
  }

  private handleSocketFailure(): void {
    if (this.intentionalClose) return
    if (this.state.stage === 'battle' && this.state.session) {
      this.state.session.setConnectionStatus('disconnected')
      this.setState({ connection: 'disconnected' })
      return
    }
    this.setState({
      stage: 'error',
      connection: 'disconnected',
      errorCode: 'CONNECTION_FAILED',
      errorMessage: errorMessageForCode('CONNECTION_FAILED'),
    })
  }

  private handleSocketClose(): void {
    if (this.intentionalClose) return
    if (this.state.stage === 'battle' && this.state.session) {
      this.state.session.setConnectionStatus('disconnected')
      this.setState({ connection: 'disconnected' })
      return
    }
    if (this.state.stage === 'connecting') {
      this.setState({
        stage: 'error',
        connection: 'disconnected',
        errorCode: 'CONNECTION_FAILED',
        errorMessage: errorMessageForCode('CONNECTION_FAILED'),
      })
    } else if (this.state.stage !== 'idle' && this.state.stage !== 'error') {
      this.setState({
        connection: 'disconnected',
        errorCode: 'CONNECTION_FAILED',
        errorMessage: errorMessageForCode('CONNECTION_FAILED'),
      })
    }
  }

  private handleMessage(msg: ServerMessage): void {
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
          firstTurn: null,
        })
        return
      }
      if (msg.type === 'opponent-disconnected') {
        this.setState({
          opponentConnected: false,
          announcement: 'Opponent disconnected',
        })
      } else if (msg.type === 'opponent-reconnected') {
        this.setState({
          opponentConnected: true,
          announcement: 'Opponent reconnected',
        })
      }
      this.state.session.handleServerMessage(msg)
      return
    }

    switch (msg.type) {
      case 'room-created':
        this.setState({
          stage: 'waiting',
          roomCode: msg.roomCode,
          seat: msg.seat,
          sessionToken: msg.sessionToken,
          expiresAt: msg.expiresAt,
          connection: 'connected',
          opponentConnected: false,
          errorCode: null,
          errorMessage: null,
        })
        return

      case 'room-joined':
        this.setState({
          stage: 'faction',
          roomCode: msg.roomCode,
          seat: msg.seat,
          sessionToken: msg.sessionToken,
          connection: 'connected',
          opponentConnected: true,
          errorCode: null,
          errorMessage: null,
          announcement: 'Opponent joined',
        })
        return

      case 'opponent-joined':
        this.setState({
          stage: 'faction',
          opponentConnected: true,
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
          errorCode: null,
          errorMessage: null,
        })
        return

      case 'fleet-accepted':
        this.setState({ fleetAccepted: true, errorCode: null, errorMessage: null })
        if (this.pendingReadyAfterFleet) {
          this.pendingReadyAfterFleet = false
          this.transport.send({
            type: 'ready',
            seq: this.nextSeq(),
            ready: true,
          })
        }
        return

      case 'player-ready':
        this.setState({
          ready: {
            ...this.state.ready,
            [msg.seat]: msg.ready,
          },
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
          session,
          errorCode: null,
          errorMessage: null,
        })
        return
      }

      case 'opponent-disconnected':
        this.setState({
          opponentConnected: false,
          announcement: 'Opponent disconnected',
        })
        return

      case 'opponent-reconnected':
        this.setState({
          opponentConnected: true,
          announcement: 'Opponent reconnected',
        })
        return

      case 'error': {
        const isExpired = msg.code === 'ROOM_NOT_FOUND' && /expir/i.test(msg.message)
        const errorCode = isExpired ? 'ROOM_EXPIRED' : msg.code
        const errorMessage = errorMessageForCode(errorCode, msg.message)
        if (this.state.stage === 'connecting') {
          this.setState({
            stage: 'error',
            errorCode,
            errorMessage,
          })
        } else {
          this.pendingReadyAfterFleet = false
          this.setState({
            errorCode,
            errorMessage,
          })
        }
        return
      }

      case 'state-sync': {
        const roomCode = normalizeRoomCode(msg.roomCode)
        this.setState({
          roomCode,
          seat: msg.seat,
          factions: msg.factions,
          ready: msg.ready,
          seed: msg.seed,
          rocks: msg.rocks,
          firstTurn: msg.firstTurn,
          opponentConnected: msg.opponentConnected,
          connection: 'connected',
          stage:
            msg.phase === 'waiting'
              ? 'waiting'
              : msg.phase === 'faction'
                ? 'faction'
                : msg.phase === 'placement'
                  ? 'placement'
                  : 'battle',
        })
        return
      }

      default:
        return
    }
  }
}
