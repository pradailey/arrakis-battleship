import type { FactionId } from '../../src/game/faction'
import { newGame, playMove, powerMove, shotMove } from '../../src/game/game'
import type { GameState, Move } from '../../src/game/game'
import { rocksForSeed } from '../../src/game/rocks'
import { BOARD_SIZE } from '../../src/game/types'
import type { Coord, InvalidReason, PlacedShip } from '../../src/game/types'
import {
  MAX_CONSECUTIVE_SKIPS,
  PROTOCOL_VERSION,
  parseClientMessage,
  roomCodeSchema,
  serverMessageSchema,
} from '../../src/shared/protocol'
import type {
  ClientMessage,
  ErrorCode,
  GameOverPayload,
  GameOverReason,
  MpReplayEvent,
  MpWinner,
  PublicBattleEvent,
  RoomClosedReason,
  RoomPhase,
  Seat,
  SeatCounts,
  ServerMessage,
} from '../../src/shared/protocol'
import type { ServerConfig } from './config'
import { FLEET_ERROR_TEXT, validateFleet } from './fleet'
import { coinFlip, cryptoRandomBytes, generateSeed, generateToken } from './random'
import type { RandomBytes } from './random'
import {
  boardOf,
  coords,
  opponentBoard,
  otherSeat,
  ownBoard,
  publicBattleState,
  publicEvent,
  replayEvent,
  ships,
  sideOf,
  target as wireTarget,
  turnOf,
  winnerSeat,
} from './wire'

/** How a socket reached the room: the create endpoint or the join/reconnect endpoint. */
export type ConnIntent = 'create' | 'join'
export type Conn = { readonly id: string; readonly intent: ConnIntent }

/** WebSocket close codes the server uses (4000-4999 are application codes). */
export const CLOSE = {
  normal: 1000,
  tooLarge: 1009,
  notFound: 4004,
  full: 4009,
  badToken: 4003,
  replaced: 4010,
  closed: 4011,
  rateLimited: 4029,
} as const

export type Effect =
  | { readonly kind: 'send'; readonly conn: string; readonly msg: ServerMessage }
  | {
      readonly kind: 'close'
      readonly conn: string
      readonly code: number
      readonly reason: string
    }
  | { readonly kind: 'bind'; readonly conn: string; readonly seat: Seat }
  /** Delete the room's storage and close every socket. */
  | { readonly kind: 'destroy' }

type PlaceFleetMessage = Extract<ClientMessage, { type: 'place-fleet' }>

type SeatState = {
  token: string
  connId: string | null
  /** When the seat's reconnect grace ends, while its socket is gone; else null. */
  graceEndsAt: number | null
  /** Highest action sequence number handled for this seat. */
  lastSeq: number
  faction: FactionId | null
  fleet: PlacedShip[] | null
  ready: boolean
  rematch: boolean
}

/** Everything the room persists between messages (plain JSON). */
export type RoomSnapshot = {
  version: 1
  code: string | null
  phase: RoomPhase
  closed: boolean
  lastActivityAt: number
  seats: { host: SeatState | null; guest: SeatState | null }
  seed: number | null
  rocks: Coord[]
  firstTurn: Seat | null
  game: GameState | null
  turnDeadline: number | null
  consecutiveSkips: SeatCounts
  eventId: number
  replay: MpReplayEvent[]
  /** How many of `game.match.events` are already in `replay`. */
  replayed: number
  gameOver: GameOverPayload | null
  finishedAt: number | null
}

export type RoomDeps = {
  readonly random?: RandomBytes
  /** Test hooks: fix the match seed or who moves first. */
  readonly pickSeed?: () => number
  readonly pickFirstTurn?: () => Seat
}

const SEATS: readonly Seat[] = ['host', 'guest']

const REASON_CODE: Readonly<Record<InvalidReason, ErrorCode>> = {
  'out-of-bounds': 'OUT_OF_BOUNDS',
  repeat: 'ALREADY_STRUCK',
  'not-your-turn': 'NOT_YOUR_TURN',
  'game-over': 'INVALID_STATE',
  'power-locked': 'POWER_LOCKED',
  'wreck-blocked': 'WRECK_BLOCKED',
  'rock-blocked': 'ROCK_BLOCKED',
}

const REASON_TEXT: Readonly<Record<InvalidReason, string>> = {
  'out-of-bounds': 'That target is off the board',
  repeat: 'That cell has already been struck',
  'not-your-turn': 'It is not your turn',
  'game-over': 'The match is over',
  'power-locked': 'No special charge is stored',
  'wreck-blocked': 'A sunken wreck blocks the worm',
  'rock-blocked': 'Rock blocks the worm',
}

export const emptySnapshot = (now: number): RoomSnapshot => ({
  version: 1,
  code: null,
  phase: 'waiting',
  closed: false,
  lastActivityAt: now,
  seats: { host: null, guest: null },
  seed: null,
  rocks: [],
  firstTurn: null,
  game: null,
  turnDeadline: null,
  consecutiveSkips: { host: 0, guest: 0 },
  eventId: 0,
  replay: [],
  replayed: 0,
  gameOver: null,
  finishedAt: null,
})

type Bucket = { windowStart: number; count: number }

/**
 * The authoritative room state machine: waiting → faction → placement → battle → finished. It is
 * pure (no Cloudflare APIs): the Durable Object feeds it socket messages, closes and alarms, and
 * carries out the effects it returns. All rules come from the shared `src/game` engine.
 */
export class RoomEngine {
  private s: RoomSnapshot
  private out: Effect[] = []
  /** Per-connection rate-limit windows (in memory only; reset if the object is evicted). */
  private readonly buckets = new Map<string, Bucket>()
  private readonly random: RandomBytes
  private readonly config: ServerConfig
  private readonly deps: RoomDeps

  constructor(
    config: ServerConfig,
    snapshot: RoomSnapshot | null,
    deps: RoomDeps = {},
    now: number = Date.now(),
  ) {
    this.config = config
    this.deps = deps
    this.s = snapshot ?? emptySnapshot(now)
    this.random = deps.random ?? cryptoRandomBytes
  }

  snapshot(): RoomSnapshot {
    return this.s
  }

  get phase(): RoomPhase {
    return this.s.phase
  }

  get closed(): boolean {
    return this.s.closed
  }

  /** True once a create socket has claimed this room (its code is then in use). */
  get reserved(): boolean {
    return this.s.code !== null
  }

  /** Claims the room for a new create socket. Returns false if the code is already in use. */
  reserve(code: string, now: number): boolean {
    if (this.s.code !== null || !roomCodeSchema.safeParse(code).success) return false
    this.s = { ...emptySnapshot(now), code }
    return true
  }

  /** The next time `tick` has work to do, or null. */
  nextAlarm(): number | null {
    const s = this.s
    if (s.closed || s.code === null) return null
    const times: number[] = []
    for (const seat of SEATS) {
      const g = s.seats[seat]?.graceEndsAt
      if (g != null) times.push(g)
    }
    if (s.phase === 'battle' && s.turnDeadline !== null) times.push(s.turnDeadline)
    if (s.phase === 'finished')
      times.push((s.finishedAt ?? s.lastActivityAt) + this.config.finishedRoomTtlMs)
    else if (s.phase !== 'battle') times.push(s.lastActivityAt + this.config.roomIdleTtlMs)
    return times.length ? Math.min(...times) : null
  }

  // -------------------------------------------------------------------------
  // Inputs
  // -------------------------------------------------------------------------

  /** One raw WebSocket message from `conn`. */
  receive(conn: Conn, raw: string | ArrayBuffer, now: number): Effect[] {
    this.out = []
    if (this.s.closed) {
      this.reject(conn.id, 'ROOM_NOT_FOUND', 'That room has closed', CLOSE.notFound)
      return this.flush()
    }
    if (!this.allow(conn.id, now)) return this.flush()
    if (typeof raw !== 'string') {
      this.error(conn.id, 'INVALID_MESSAGE', 'Messages must be JSON text')
      return this.flush()
    }
    if (new TextEncoder().encode(raw).byteLength > this.config.maxMessageBytes) {
      this.error(conn.id, 'MESSAGE_TOO_LARGE', 'Message too large')
      return this.flush()
    }
    let json: unknown
    try {
      json = JSON.parse(raw)
    } catch {
      this.error(conn.id, 'INVALID_MESSAGE', 'Message is not valid JSON')
      return this.flush()
    }
    const versioned =
      typeof json === 'object' && json !== null && 'protocolVersion' in json
        ? (json as { protocolVersion: unknown }).protocolVersion
        : PROTOCOL_VERSION
    if (versioned !== PROTOCOL_VERSION) {
      this.error(conn.id, 'UNSUPPORTED_VERSION', `This server speaks protocol ${PROTOCOL_VERSION}`)
      return this.flush()
    }
    const parsed = parseClientMessage(json)
    if (!parsed.success) {
      this.error(conn.id, 'INVALID_MESSAGE', 'Message does not match the protocol')
      return this.flush()
    }
    this.dispatch(conn, parsed.data, now)
    return this.flush()
  }

  /** The socket `connId` closed or errored. */
  disconnect(connId: string, now: number): Effect[] {
    this.out = []
    this.buckets.delete(connId)
    const seat = this.seatOfConn(connId)
    if (!seat || this.s.closed) return this.flush()
    const st = this.seat(seat)
    st.connId = null
    if (this.s.phase === 'finished') {
      if (SEATS.every((x) => !this.s.seats[x]?.connId)) this.destroy()
      return this.flush()
    }
    st.graceEndsAt = now + this.config.reconnectGraceMs
    this.sendSeat(otherSeat(seat), { type: 'opponent-disconnected', graceEndsAt: st.graceEndsAt })
    return this.flush()
  }

  /** Alarm: reconnect grace, turn timeout, idle and finished-room expiry. */
  tick(now: number): Effect[] {
    this.out = []
    const s = this.s
    if (s.closed || s.code === null) return this.flush()
    for (const seat of SEATS) {
      const g = s.seats[seat]?.graceEndsAt
      if (g == null || g > now || s.closed) continue
      this.graceExpired(seat, now)
    }
    if (!s.closed && s.phase === 'battle' && s.turnDeadline !== null && s.turnDeadline <= now) {
      this.skipTurn(now)
    }
    if (!s.closed && s.phase === 'finished') {
      if ((s.finishedAt ?? s.lastActivityAt) + this.config.finishedRoomTtlMs <= now)
        this.close('expired')
    } else if (
      !s.closed &&
      s.phase !== 'battle' &&
      s.lastActivityAt + this.config.roomIdleTtlMs <= now
    ) {
      this.close('expired')
    }
    return this.flush()
  }

  // -------------------------------------------------------------------------
  // Dispatch
  // -------------------------------------------------------------------------

  private dispatch(conn: Conn, msg: ClientMessage, now: number): void {
    if (msg.type === 'ping') {
      this.send(conn.id, { type: 'pong', ts: msg.ts, serverTime: now })
      return
    }
    const seat = this.seatOfConn(conn.id)
    if (msg.type === 'create-room' || msg.type === 'join-room' || msg.type === 'reconnect') {
      if (seat) {
        this.error(conn.id, 'INVALID_STATE', 'This connection already holds a seat')
        return
      }
      if (msg.type === 'create-room') this.createRoom(conn, now)
      else if (msg.type === 'join-room') this.joinRoom(conn, msg.roomCode, now)
      else this.reconnect(conn, msg.roomCode, msg.sessionToken, now)
      return
    }
    if (!seat) {
      this.error(conn.id, 'INVALID_STATE', 'Create or join a room first')
      return
    }
    const st = this.seat(seat)
    if (msg.seq === st.lastSeq) return // a resent duplicate: already handled
    if (msg.seq < st.lastSeq) {
      this.error(
        conn.id,
        'STALE_SEQUENCE',
        `Sequence ${msg.seq} is older than ${st.lastSeq}`,
        msg.seq,
      )
      return
    }
    st.lastSeq = msg.seq
    this.s.lastActivityAt = now
    switch (msg.type) {
      case 'select-faction':
        return this.selectFaction(seat, msg.faction, msg.seq)
      case 'place-fleet':
        return this.placeFleet(seat, msg.ships, msg.seq)
      case 'ready':
        return this.setReady(seat, msg.ready, msg.seq, now)
      case 'fire':
        return this.move(seat, shotMove(msg.coord), msg.seq, now)
      case 'fire-power': {
        const t = wireTarget(msg.target)
        return this.move(seat, powerMove(t), msg.seq, now)
      }
      case 'rematch':
        return this.rematch(seat, msg.seq)
      case 'leave':
        return this.leave(seat, now)
    }
  }

  // -------------------------------------------------------------------------
  // Lobby
  // -------------------------------------------------------------------------

  private createRoom(conn: Conn, now: number): void {
    const s = this.s
    if (conn.intent !== 'create' || s.code === null || s.seats.host !== null) {
      this.error(conn.id, 'INVALID_STATE', 'Open the create endpoint to make a new room')
      return
    }
    s.seats.host = this.newSeat(conn.id)
    s.lastActivityAt = now
    this.bind(conn.id, 'host')
    this.send(conn.id, {
      type: 'room-created',
      protocolVersion: PROTOCOL_VERSION,
      roomCode: s.code,
      seat: 'host',
      sessionToken: s.seats.host.token,
      expiresAt: now + this.config.roomIdleTtlMs,
    })
  }

  private joinRoom(conn: Conn, code: string, now: number): void {
    const s = this.s
    if (conn.intent !== 'join' || s.code !== code || s.seats.host === null) {
      this.reject(conn.id, 'ROOM_NOT_FOUND', 'No room with that code', CLOSE.notFound)
      return
    }
    if (s.seats.guest !== null || s.phase !== 'waiting') {
      this.reject(conn.id, 'ROOM_FULL', 'That room already has two players', CLOSE.full)
      return
    }
    s.seats.guest = this.newSeat(conn.id)
    s.phase = 'faction'
    s.lastActivityAt = now
    this.bind(conn.id, 'guest')
    this.send(conn.id, {
      type: 'room-joined',
      protocolVersion: PROTOCOL_VERSION,
      roomCode: code,
      seat: 'guest',
      sessionToken: s.seats.guest.token,
    })
    this.sendSeat('host', { type: 'opponent-joined', phase: 'faction' })
  }

  private reconnect(conn: Conn, code: string, token: string, now: number): void {
    const s = this.s
    if (conn.intent !== 'join' || s.code !== code) {
      this.reject(conn.id, 'ROOM_NOT_FOUND', 'No room with that code', CLOSE.notFound)
      return
    }
    const seat = SEATS.find((x) => s.seats[x]?.token === token)
    if (!seat) {
      this.reject(
        conn.id,
        'INVALID_SESSION_TOKEN',
        'That seat token is not valid here',
        CLOSE.badToken,
      )
      return
    }
    const st = this.seat(seat)
    const wasAway = st.connId === null
    if (st.connId !== null) {
      this.out.push({
        kind: 'close',
        conn: st.connId,
        code: CLOSE.replaced,
        reason: 'Replaced by a new connection',
      })
    }
    st.connId = conn.id
    st.graceEndsAt = null
    s.lastActivityAt = now
    this.bind(conn.id, seat)
    this.send(conn.id, this.stateSync(seat))
    if (wasAway) this.sendSeat(otherSeat(seat), { type: 'opponent-reconnected' })
  }

  private selectFaction(seat: Seat, faction: FactionId, seq: number): void {
    const s = this.s
    if (s.phase !== 'faction')
      return this.seatError(seat, 'INVALID_STATE', 'Factions are not being chosen now', seq)
    const st = this.seat(seat)
    const other = s.seats[otherSeat(seat)]
    if (st.faction !== null)
      return this.seatError(seat, 'INVALID_STATE', 'Your faction is locked in', seq)
    if (seat === 'guest' && other?.faction == null) {
      return this.seatError(seat, 'HOST_PICKS_FIRST', 'The host picks a faction first', seq)
    }
    if (other?.faction === faction) {
      return this.seatError(seat, 'FACTION_TAKEN', 'Your opponent already leads that faction', seq)
    }
    st.faction = faction
    const factions = { host: s.seats.host?.faction ?? null, guest: s.seats.guest?.faction ?? null }
    this.broadcast({ type: 'faction-selected', seat, faction, factions })
    if (factions.host && factions.guest) this.startPlacement()
  }

  private startPlacement(): void {
    const s = this.s
    const seed = this.deps.pickSeed?.() ?? generateSeed(this.random)
    s.phase = 'placement'
    s.seed = seed
    s.rocks = rocksForSeed(seed)
    this.broadcast({
      type: 'placement-start',
      seed,
      rocks: coords(s.rocks),
      factions: this.factions(),
    })
  }

  private placeFleet(seat: Seat, list: PlaceFleetMessage['ships'], seq: number): void {
    const s = this.s
    if (s.phase !== 'placement')
      return this.seatError(seat, 'INVALID_STATE', 'Ships are not being placed now', seq)
    const st = this.seat(seat)
    if (st.ready)
      return this.seatError(seat, 'INVALID_STATE', 'Cancel Start Battle before moving ships', seq)
    const check = validateFleet(list, s.rocks)
    if (!check.ok) return this.seatError(seat, 'INVALID_FLEET', FLEET_ERROR_TEXT[check.reason], seq)
    st.fleet = check.ships
    this.sendSeat(seat, { type: 'fleet-accepted', seq })
  }

  private setReady(seat: Seat, ready: boolean, seq: number, now: number): void {
    const s = this.s
    if (s.phase !== 'placement')
      return this.seatError(seat, 'INVALID_STATE', 'The battle has not been set up', seq)
    const st = this.seat(seat)
    if (ready && !st.fleet)
      return this.seatError(seat, 'FLEET_NOT_PLACED', 'Place your whole fleet first', seq)
    if (st.ready === ready) return
    st.ready = ready
    this.broadcast({ type: 'player-ready', seat, ready })
    if (s.seats.host?.ready && s.seats.guest?.ready) this.startBattle(now)
  }

  private startBattle(now: number): void {
    const s = this.s
    const host = this.seat('host')
    const guest = this.seat('guest')
    const first = this.deps.pickFirstTurn?.() ?? coinFlip(this.random)
    // The shared engine generates a fleet for its `ai` side from the seed; the guest's own fleet
    // replaces it. The rest of the state (rocks, RNG for worm lines) is exactly single-player's.
    const base = newGame(host.fleet!, s.seed!, { rocks: s.rocks, playerFaction: host.faction! })
    s.game = {
      ...base,
      phase: first === 'host' ? 'player-turn' : 'ai-turn',
      ai: { ...base.ai, ships: [...guest.fleet!] },
      match: { ...base.match, fleets: { player: [...host.fleet!], ai: [...guest.fleet!] } },
    }
    s.phase = 'battle'
    s.firstTurn = first
    s.turnDeadline = now + this.config.turnTimeoutMs
    s.consecutiveSkips = { host: 0, guest: 0 }
    s.eventId = 0
    s.replay = []
    s.replayed = 0
    this.broadcast({
      type: 'match-start',
      seed: s.seed!,
      rocks: coords(s.rocks),
      factions: this.factions(),
      firstTurn: first,
      turnDeadline: s.turnDeadline,
    })
  }

  // -------------------------------------------------------------------------
  // Battle
  // -------------------------------------------------------------------------

  private move(seat: Seat, move: Move, seq: number, now: number): void {
    const s = this.s
    if (s.phase !== 'battle' || !s.game)
      return this.seatError(seat, 'INVALID_STATE', 'No battle is under way', seq)
    if (turnOf(s.game) !== seat)
      return this.seatError(seat, 'NOT_YOUR_TURN', REASON_TEXT['not-your-turn'], seq)
    const res = playMove(s.game, sideOf(seat), move)
    if (!res.ok) return this.seatError(seat, REASON_CODE[res.reason], REASON_TEXT[res.reason], seq)
    s.game = res.state
    s.consecutiveSkips = { ...s.consecutiveSkips, [seat]: 0 }
    this.syncReplay()
    const events = res.events.flatMap((e) => publicEvent(e, res.state) ?? [])
    s.turnDeadline = res.state.phase === 'over' ? null : now + this.config.turnTimeoutMs
    this.broadcastBattle(seat, events, seq)
    if (res.state.phase === 'over')
      this.finish(winnerSeat(res.state.winner ?? 'draw'), 'fleet-sunk', now)
  }

  /** The player to move let the turn clock run out: pass the turn, forfeiting on the third. */
  private skipTurn(now: number): void {
    const s = this.s
    const game = s.game!
    const seat = turnOf(game)!
    const skips = s.consecutiveSkips[seat] + 1
    s.consecutiveSkips = { ...s.consecutiveSkips, [seat]: skips }
    s.replay.push({ type: 'turn-skipped', round: game.round, seat, consecutiveSkips: skips })
    // Same hand-over as the engine's own turn pass; a skipped turn is not a move.
    s.game =
      game.phase === 'player-turn'
        ? { ...game, phase: 'ai-turn' }
        : { ...game, phase: 'player-turn', round: game.round + 1 }
    s.turnDeadline = now + this.config.turnTimeoutMs
    this.broadcastBattle(seat, [{ type: 'turn-skipped', seat, consecutiveSkips: skips }])
    if (skips >= MAX_CONSECUTIVE_SKIPS) this.finish(otherSeat(seat), 'forfeit-inactivity', now)
  }

  private broadcastBattle(actor: Seat, events: PublicBattleEvent[], seq?: number): void {
    const s = this.s
    s.eventId++
    this.broadcast({
      type: 'battle-events',
      eventId: s.eventId,
      ...(seq !== undefined ? { seq } : {}),
      actor,
      events,
      state: publicBattleState(s.game!, s.consecutiveSkips, s.turnDeadline),
    })
  }

  private syncReplay(): void {
    const s = this.s
    const all = s.game!.match.events
    for (let i = s.replayed; i < all.length; i++) s.replay.push(replayEvent(all[i]!))
    s.replayed = all.length
  }

  private finish(winner: MpWinner, reason: GameOverReason, now: number): void {
    const s = this.s
    const game = s.game!
    s.phase = 'finished'
    s.finishedAt = now
    s.lastActivityAt = now
    s.turnDeadline = null
    s.game =
      game.phase === 'over'
        ? game
        : { ...game, phase: 'over', winner: winner === 'draw' ? 'draw' : sideOf(winner) }
    for (const seat of SEATS) {
      const st = s.seats[seat]
      if (st) {
        st.graceEndsAt = null
        st.rematch = false
      }
    }
    s.gameOver = {
      winner,
      reason,
      seed: s.seed!,
      rocks: coords(s.rocks),
      factions: this.factions(),
      firstTurn: s.firstTurn!,
      fleets: { host: ships(game.player.ships), guest: ships(game.ai.ships) },
      events: [...s.replay],
    }
    this.broadcast({ type: 'game-over', ...s.gameOver })
  }

  // -------------------------------------------------------------------------
  // After the match, leaving, timeouts
  // -------------------------------------------------------------------------

  private rematch(seat: Seat, seq: number): void {
    const s = this.s
    if (s.phase !== 'finished' || !s.gameOver)
      return this.seatError(seat, 'INVALID_STATE', 'The match is not over', seq)
    const other = s.seats[otherSeat(seat)]
    if (!other?.connId) return this.seatError(seat, 'INVALID_STATE', 'Your opponent has left', seq)
    const st = this.seat(seat)
    if (st.rematch) return
    st.rematch = true
    this.broadcast({ type: 'rematch-requested', by: seat })
    if (!other.rematch) return
    for (const x of SEATS) {
      const p = this.seat(x)
      p.fleet = null
      p.ready = false
      p.rematch = false
    }
    Object.assign(s, {
      game: null,
      firstTurn: null,
      turnDeadline: null,
      consecutiveSkips: { host: 0, guest: 0 },
      eventId: 0,
      replay: [],
      replayed: 0,
      gameOver: null,
      finishedAt: null,
    })
    this.broadcast({ type: 'rematch-started', phase: 'placement' })
    this.startPlacement()
  }

  private leave(seat: Seat, now: number): void {
    const st = this.seat(seat)
    if (st.connId)
      this.out.push({ kind: 'close', conn: st.connId, code: CLOSE.normal, reason: 'Left the room' })
    st.connId = null
    st.graceEndsAt = null
    if (this.s.phase === 'battle') this.finish(otherSeat(seat), 'opponent-left', now)
    else this.close('opponent-left')
  }

  private graceExpired(seat: Seat, now: number): void {
    const s = this.s
    this.seat(seat).graceEndsAt = null
    if (s.phase === 'battle') this.finish(otherSeat(seat), 'forfeit-disconnect', now)
    else if (s.phase !== 'finished') this.close('opponent-disconnected')
  }

  /** Tells whoever is still connected why the room closed, then deletes it. */
  private close(reason: RoomClosedReason): void {
    this.broadcast({ type: 'room-closed', reason })
    this.destroy()
  }

  private destroy(): void {
    const s = this.s
    for (const seat of SEATS) {
      const id = s.seats[seat]?.connId
      if (id) this.out.push({ kind: 'close', conn: id, code: CLOSE.closed, reason: 'Room closed' })
    }
    s.closed = true
    this.out.push({ kind: 'destroy' })
  }

  // -------------------------------------------------------------------------
  // Views and helpers
  // -------------------------------------------------------------------------

  /** Everything `seat` may know, for a reconnecting client. */
  stateSync(seat: Seat): ServerMessage {
    const s = this.s
    const me = this.seat(seat)
    const them = s.seats[otherSeat(seat)]
    const game = s.game
    return {
      type: 'state-sync',
      protocolVersion: PROTOCOL_VERSION,
      roomCode: s.code!,
      seat,
      phase: s.phase,
      opponentConnected: Boolean(them?.connId),
      graceEndsAt: them?.graceEndsAt ?? null,
      factions: { host: s.seats.host?.faction ?? null, guest: s.seats.guest?.faction ?? null },
      ready: { host: Boolean(s.seats.host?.ready), guest: Boolean(s.seats.guest?.ready) },
      seed: s.seed,
      rocks: coords(s.rocks),
      firstTurn: s.firstTurn,
      battle: game ? publicBattleState(game, s.consecutiveSkips, s.turnDeadline) : null,
      ownBoard: game
        ? ownBoard(boardOf(game, seat))
        : me.fleet
          ? {
              ships: ships(me.fleet),
              struck: Array.from({ length: BOARD_SIZE }, () =>
                Array<boolean>(BOARD_SIZE).fill(false),
              ),
            }
          : null,
      opponentBoard: game ? opponentBoard(boardOf(game, otherSeat(seat))) : null,
      eventId: s.eventId,
      lastAckSeq: me.lastSeq,
      rematchRequested: {
        host: Boolean(s.seats.host?.rematch),
        guest: Boolean(s.seats.guest?.rematch),
      },
      gameOver: s.gameOver,
    }
  }

  private factions() {
    return { host: this.seat('host').faction!, guest: this.seat('guest').faction! }
  }

  private newSeat(connId: string): SeatState {
    return {
      token: generateToken(this.random),
      connId,
      graceEndsAt: null,
      lastSeq: 0,
      faction: null,
      fleet: null,
      ready: false,
      rematch: false,
    }
  }

  private seat(seat: Seat): SeatState {
    const st = this.s.seats[seat]
    if (!st) throw new Error(`No ${seat} in this room`)
    return st
  }

  private seatOfConn(connId: string): Seat | null {
    return SEATS.find((x) => this.s.seats[x]?.connId === connId) ?? null
  }

  /** Fixed-window rate limit. Drops over-limit messages; closes a connection that keeps flooding. */
  private allow(connId: string, now: number): boolean {
    const { rateLimitMessages: limit, rateLimitWindowMs: windowMs } = this.config
    let b = this.buckets.get(connId)
    if (!b || now - b.windowStart >= windowMs) {
      b = { windowStart: now, count: 0 }
      this.buckets.set(connId, b)
    }
    b.count++
    if (b.count <= limit) return true
    if (b.count === limit + 1) this.error(connId, 'RATE_LIMITED', 'Too many messages; slow down')
    if (b.count > limit * 2)
      this.out.push({
        kind: 'close',
        conn: connId,
        code: CLOSE.rateLimited,
        reason: 'Rate limited',
      })
    return false
  }

  private bind(conn: string, seat: Seat): void {
    this.out.push({ kind: 'bind', conn, seat })
  }

  private send(conn: string, msg: ServerMessage): void {
    this.out.push({ kind: 'send', conn, msg })
  }

  private sendSeat(seat: Seat, msg: ServerMessage): void {
    const id = this.s.seats[seat]?.connId
    if (id) this.send(id, msg)
  }

  private broadcast(msg: ServerMessage): void {
    for (const seat of SEATS) this.sendSeat(seat, msg)
  }

  private error(conn: string, code: ErrorCode, message: string, seq?: number): void {
    this.send(conn, { type: 'error', code, message, ...(seq !== undefined ? { seq } : {}) })
  }

  private seatError(seat: Seat, code: ErrorCode, message: string, seq: number): void {
    const id = this.s.seats[seat]?.connId
    if (id) this.error(id, code, message, seq)
  }

  private reject(conn: string, code: ErrorCode, message: string, closeCode: number): void {
    this.error(conn, code, message)
    this.out.push({ kind: 'close', conn, code: closeCode, reason: message })
  }

  /**
   * Hands back the effects, checking every outgoing message against the protocol schema first
   * (the schema also enforces the hidden-information rules). A message that fails is replaced by
   * an INTERNAL_ERROR rather than sent.
   */
  private flush(): Effect[] {
    const out = this.out.map((e): Effect => {
      if (e.kind !== 'send' || serverMessageSchema.safeParse(e.msg).success) return e
      console.error(`room: dropped an invalid outgoing ${e.msg.type} message`)
      return {
        kind: 'send',
        conn: e.conn,
        msg: { type: 'error', code: 'INTERNAL_ERROR', message: 'Server error' },
      }
    })
    this.out = []
    return out
  }
}
