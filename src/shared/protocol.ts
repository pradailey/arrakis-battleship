import { z } from 'zod'
import { BOARD_SIZE } from '../game/types'
import { WORM_LENGTH } from '../game/worm'

/**
 * Wire protocol version. Incremented on breaking changes to message shapes.
 * Clients send this on room creation, join, and reconnect; the server rejects mismatches
 * with `UNSUPPORTED_VERSION`.
 */
export const PROTOCOL_VERSION = 1 as const

/**
 * Unambiguous uppercase alphanumeric alphabet for room codes (32 chars: no 0/O, 1/I).
 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_MIN_LENGTH = 5
export const ROOM_CODE_MAX_LENGTH = 6
export const ROOM_CODE_DEFAULT_LENGTH = 6
const ROOM_CODE_PATTERN = new RegExp(
  `^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_MIN_LENGTH},${ROOM_CODE_MAX_LENGTH}}$`,
)

/** Shared timing and size limits for the room state machine and transport. */
export const ROOM_IDLE_TTL_MS = 15 * 60 * 1000
export const TURN_TIMEOUT_MS = 120 * 1000
export const MAX_CONSECUTIVE_SKIPS = 3
export const RECONNECT_GRACE_MS = 60 * 1000
export const MAX_CLIENT_MESSAGE_BYTES = 8 * 1024

/**
 * WebSocket path on the game server. Open `/ws` to create a room (the server picks the code), or
 * `/ws/<CODE>` to join or reconnect to that room.
 */
export const MP_SOCKET_PATH = '/ws'

/** The WebSocket URL for creating a room (no code) or joining/reconnecting to `roomCode`. */
export function roomSocketUrl(serverUrl: string, roomCode?: string): string {
  const base = serverUrl.replace(/\/+$/, '')
  return roomCode ? `${base}${MP_SOCKET_PATH}/${roomCode}` : `${base}${MP_SOCKET_PATH}`
}

// ---------------------------------------------------------------------------
// Primitives & shared domain schemas
// ---------------------------------------------------------------------------

/** Player seat in a multiplayer room. Host creates the room and picks faction first. */
export const seatSchema = z.enum(['host', 'guest'])
export type Seat = z.infer<typeof seatSchema>

export const factionIdSchema = z.enum(['fremen', 'harkonnen'])
export type ProtocolFactionId = z.infer<typeof factionIdSchema>

export const orientationSchema = z.enum(['h', 'v'])
export type ProtocolOrientation = z.infer<typeof orientationSchema>

export const coordSchema = z.strictObject({
  r: z
    .number()
    .int()
    .min(0)
    .max(BOARD_SIZE - 1),
  c: z
    .number()
    .int()
    .min(0)
    .max(BOARD_SIZE - 1),
})
export type ProtocolCoord = z.infer<typeof coordSchema>

export const placedShipSchema = z.strictObject({
  id: z.string().min(1).max(32),
  name: z.string().min(1).max(64),
  size: z.number().int().min(1).max(BOARD_SIZE),
  origin: coordSchema,
  orientation: orientationSchema,
})
export type ProtocolPlacedShip = z.infer<typeof placedShipSchema>

export const shotResultSchema = z.enum(['miss', 'hit', 'sunk', 'rock'])
export type ProtocolShotResult = z.infer<typeof shotResultSchema>

export const normalWeaponIdSchema = z.enum(['maula', 'artillery'])
export type ProtocolNormalWeaponId = z.infer<typeof normalWeaponIdSchema>

export const powerIdSchema = z.enum(['thumper', 'lasgun'])
export type ProtocolPowerId = z.infer<typeof powerIdSchema>

export const powerTargetSchema = z.strictObject({
  coord: coordSchema,
  orientation: orientationSchema.optional(),
})
export type ProtocolPowerTarget = z.infer<typeof powerTargetSchema>

export const cellViewSchema = z.enum(['unknown', 'miss', 'hit', 'sunk', 'rock'])
export type ProtocolCellView = z.infer<typeof cellViewSchema>

export const roomCodeSchema = z.string().regex(ROOM_CODE_PATTERN, 'Invalid room code')
export type RoomCode = z.infer<typeof roomCodeSchema>

/** Opaque per-seat token issued on room create/join and presented on reconnect. */
export const sessionTokenSchema = z.string().min(16).max(128)
export type SessionToken = z.infer<typeof sessionTokenSchema>

/** Strictly positive, monotonically increasing per-client action sequence number. */
export const seqSchema = z.number().int().min(1)
export type ActionSeq = z.infer<typeof seqSchema>

/** Unsigned 32-bit match seed (rocks, worm choices, coin flip). */
export const seedSchema = z.number().int().min(0).max(0xffffffff)

export const timestampSchema = z.number().int().nonnegative()

export const wormLineSchema = z.array(coordSchema).length(WORM_LENGTH)

export const roomPhaseSchema = z.enum(['waiting', 'faction', 'placement', 'battle', 'finished'])
export type RoomPhase = z.infer<typeof roomPhaseSchema>

export const mpWinnerSchema = z.enum(['host', 'guest', 'draw'])
export type MpWinner = z.infer<typeof mpWinnerSchema>

export const gameOverReasonSchema = z.enum([
  'fleet-sunk',
  'forfeit-inactivity',
  'forfeit-disconnect',
  'opponent-left',
])
export type GameOverReason = z.infer<typeof gameOverReasonSchema>

export const errorCodeSchema = z.enum([
  'INVALID_MESSAGE',
  'UNSUPPORTED_VERSION',
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'INVALID_SESSION_TOKEN',
  'INVALID_STATE',
  'FACTION_TAKEN',
  'HOST_PICKS_FIRST',
  'INVALID_FLEET',
  'FLEET_NOT_PLACED',
  'NOT_YOUR_TURN',
  'OUT_OF_BOUNDS',
  'ALREADY_STRUCK',
  'POWER_LOCKED',
  'ROCK_BLOCKED',
  'WRECK_BLOCKED',
  'STALE_SEQUENCE',
  'RATE_LIMITED',
  'MESSAGE_TOO_LARGE',
  'INTERNAL_ERROR',
])
export type ErrorCode = z.infer<typeof errorCodeSchema>

export const seatFactionsPartialSchema = z.strictObject({
  host: factionIdSchema.nullable(),
  guest: factionIdSchema.nullable(),
})
export type SeatFactionsPartial = z.infer<typeof seatFactionsPartialSchema>

export const seatFactionsSchema = z.strictObject({
  host: factionIdSchema,
  guest: factionIdSchema,
})
export type SeatFactions = z.infer<typeof seatFactionsSchema>

export const seatCountsSchema = z.strictObject({
  host: z.number().int().nonnegative(),
  guest: z.number().int().nonnegative(),
})
export type SeatCounts = z.infer<typeof seatCountsSchema>

export const seatFlagsSchema = z.strictObject({
  host: z.boolean(),
  guest: z.boolean(),
})
export type SeatFlags = z.infer<typeof seatFlagsSchema>

export const struckGridSchema = z.array(z.array(z.boolean()).length(BOARD_SIZE)).length(BOARD_SIZE)

export const boardViewGridSchema = z
  .array(z.array(cellViewSchema).length(BOARD_SIZE))
  .length(BOARD_SIZE)

// ---------------------------------------------------------------------------
// Public battle events (NEVER carry unsunk opponent ship positions)
// ---------------------------------------------------------------------------

/**
 * Public shot result. `sunkShip` is permitted ONLY when `result === 'sunk'` so an unsunk ship's
 * position can never leak over the wire.
 */
export const publicShotEventSchema = z
  .strictObject({
    type: z.literal('shot'),
    by: seatSchema,
    coord: coordSchema,
    result: shotResultSchema,
    weapon: normalWeaponIdSchema,
    sunkShip: placedShipSchema.optional(),
  })
  .refine((e) => (e.result === 'sunk' ? e.sunkShip !== undefined : e.sunkShip === undefined), {
    message: 'sunkShip must be present if and only if result is "sunk"',
    path: ['sunkShip'],
  })

/**
 * Public special-weapon result. Per-cell `shots` carry only coord + result; full ship geometry
 * appears only in `sunk` for ships that sank on this strike.
 */
export const publicPowerEventSchema = z.strictObject({
  type: z.literal('power'),
  by: seatSchema,
  power: powerIdSchema,
  target: powerTargetSchema,
  area: z.array(coordSchema),
  shots: z.array(
    z.strictObject({
      coord: coordSchema,
      result: shotResultSchema,
    }),
  ),
  sunk: z.array(
    z.strictObject({
      seat: seatSchema,
      ship: placedShipSchema,
    }),
  ),
  landed: z.boolean(),
})

export const publicWormWarningEventSchema = z.strictObject({
  type: z.literal('worm-warning'),
  by: seatSchema,
  target: seatSchema,
  line: wormLineSchema,
})

/**
 * Public sandworm strike. `hits` carry only seat + coord (no ship identity/position); full ship
 * geometry appears only in `sunk` for ships that sank on this strike.
 */
export const publicWormStrikeEventSchema = z.strictObject({
  type: z.literal('worm-strike'),
  by: seatSchema,
  target: seatSchema,
  line: wormLineSchema,
  hits: z.array(
    z.strictObject({
      seat: seatSchema,
      coord: coordSchema,
    }),
  ),
  marks: z.array(coordSchema),
  sunk: z.array(
    z.strictObject({
      seat: seatSchema,
      ship: placedShipSchema,
    }),
  ),
  warned: wormLineSchema.optional(),
})

export const publicWormSkipEventSchema = z.strictObject({
  type: z.literal('worm-skip'),
  by: seatSchema,
  target: seatSchema,
  warned: wormLineSchema.nullable(),
})

export const publicTurnSkippedEventSchema = z.strictObject({
  type: z.literal('turn-skipped'),
  seat: seatSchema,
  consecutiveSkips: z.number().int().min(1).max(MAX_CONSECUTIVE_SKIPS),
})

export const publicBattleEventSchema = z.discriminatedUnion('type', [
  publicShotEventSchema,
  publicPowerEventSchema,
  publicWormWarningEventSchema,
  publicWormStrikeEventSchema,
  publicWormSkipEventSchema,
  publicTurnSkippedEventSchema,
])
export type PublicBattleEvent = z.infer<typeof publicBattleEventSchema>

/** Authoritative public battle metadata sent alongside `battle-events` and `state-sync`. */
export const publicBattleStateSchema = z.strictObject({
  turn: seatSchema.nullable(),
  round: z.number().int().min(1),
  moves: seatCountsSchema,
  charges: seatCountsSchema,
  wormSign: z.strictObject({
    host: wormLineSchema.nullable(),
    guest: wormLineSchema.nullable(),
  }),
  consecutiveSkips: seatCountsSchema,
  turnDeadline: timestampSchema.nullable(),
})
export type PublicBattleState = z.infer<typeof publicBattleStateSchema>

/** Own board snapshot for `state-sync` (includes own ships and struck grid). */
export const publicOwnBoardSchema = z.strictObject({
  ships: z.array(placedShipSchema),
  struck: struckGridSchema,
})
export type PublicOwnBoard = z.infer<typeof publicOwnBoardSchema>

/**
 * Opponent board snapshot for `state-sync`. Contains only the public `view`, `struck` grid,
 * already-sunk ships, and total `fleetSize` — never unsunk opponent ships.
 */
export const publicOpponentBoardSchema = z.strictObject({
  view: boardViewGridSchema,
  struck: struckGridSchema,
  sunkShips: z.array(placedShipSchema),
  fleetSize: z.number().int().min(0).max(10),
})
export type PublicOpponentBoard = z.infer<typeof publicOpponentBoardSchema>

// ---------------------------------------------------------------------------
// Replay / Game-Over move list (sent ONLY at game over)
// ---------------------------------------------------------------------------

export const mpReplayEventSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('shot'),
    round: z.number().int().min(1),
    by: seatSchema,
    coord: coordSchema,
    result: shotResultSchema,
  }),
  z.strictObject({
    type: z.literal('worm-warning'),
    round: z.number().int().min(1),
    by: seatSchema,
    target: seatSchema,
    line: wormLineSchema,
  }),
  z.strictObject({
    type: z.literal('worm-strike'),
    round: z.number().int().min(1),
    by: seatSchema,
    target: seatSchema,
    line: wormLineSchema,
    hits: z.array(
      z.strictObject({
        seat: seatSchema,
        coord: coordSchema,
      }),
    ),
    marks: z.array(coordSchema),
    warned: wormLineSchema.optional(),
  }),
  z.strictObject({
    type: z.literal('worm-skip'),
    round: z.number().int().min(1),
    by: seatSchema,
    target: seatSchema,
    warned: wormLineSchema.nullable(),
  }),
  z.strictObject({
    type: z.literal('power'),
    round: z.number().int().min(1),
    by: seatSchema,
    power: powerIdSchema,
    target: powerTargetSchema,
    move: z.number().int().min(1),
    shots: z.array(
      z.strictObject({
        coord: coordSchema,
        result: shotResultSchema,
      }),
    ),
    landed: z.boolean(),
  }),
  z.strictObject({
    type: z.literal('turn-skipped'),
    round: z.number().int().min(1),
    seat: seatSchema,
    consecutiveSkips: z.number().int().min(1).max(MAX_CONSECUTIVE_SKIPS),
  }),
])
export type MpReplayEvent = z.infer<typeof mpReplayEventSchema>

/** Full match outcome + both fleets + move list, sent only once the match is over. */
export const gameOverPayloadSchema = z.strictObject({
  winner: mpWinnerSchema,
  reason: gameOverReasonSchema,
  seed: seedSchema,
  rocks: z.array(coordSchema),
  factions: seatFactionsSchema,
  firstTurn: seatSchema,
  fleets: z.strictObject({
    host: z.array(placedShipSchema),
    guest: z.array(placedShipSchema),
  }),
  events: z.array(mpReplayEventSchema),
})
export type GameOverPayload = z.infer<typeof gameOverPayloadSchema>

// ---------------------------------------------------------------------------
// Client -> Server messages
// ---------------------------------------------------------------------------

export const createRoomMessageSchema = z.strictObject({
  type: z.literal('create-room'),
  protocolVersion: z.literal(PROTOCOL_VERSION),
})

export const joinRoomMessageSchema = z.strictObject({
  type: z.literal('join-room'),
  protocolVersion: z.literal(PROTOCOL_VERSION),
  roomCode: roomCodeSchema,
})

export const reconnectMessageSchema = z.strictObject({
  type: z.literal('reconnect'),
  protocolVersion: z.literal(PROTOCOL_VERSION),
  roomCode: roomCodeSchema,
  sessionToken: sessionTokenSchema,
  lastEventId: z.number().int().nonnegative().optional(),
})

export const selectFactionMessageSchema = z.strictObject({
  type: z.literal('select-faction'),
  seq: seqSchema,
  faction: factionIdSchema,
})

export const placeFleetMessageSchema = z.strictObject({
  type: z.literal('place-fleet'),
  seq: seqSchema,
  ships: z.array(placedShipSchema).min(1).max(10),
})

export const readyMessageSchema = z.strictObject({
  type: z.literal('ready'),
  seq: seqSchema,
  ready: z.boolean(),
})

export const fireMessageSchema = z.strictObject({
  type: z.literal('fire'),
  seq: seqSchema,
  coord: coordSchema,
})

export const firePowerMessageSchema = z.strictObject({
  type: z.literal('fire-power'),
  seq: seqSchema,
  target: powerTargetSchema,
})

export const rematchMessageSchema = z.strictObject({
  type: z.literal('rematch'),
  seq: seqSchema,
})

export const leaveMessageSchema = z.strictObject({
  type: z.literal('leave'),
  seq: seqSchema,
})

export const pingMessageSchema = z.strictObject({
  type: z.literal('ping'),
  ts: timestampSchema,
})

export const clientMessageSchema = z.discriminatedUnion('type', [
  createRoomMessageSchema,
  joinRoomMessageSchema,
  reconnectMessageSchema,
  selectFactionMessageSchema,
  placeFleetMessageSchema,
  readyMessageSchema,
  fireMessageSchema,
  firePowerMessageSchema,
  rematchMessageSchema,
  leaveMessageSchema,
  pingMessageSchema,
])
export type ClientMessage = z.infer<typeof clientMessageSchema>

// ---------------------------------------------------------------------------
// Server -> Client messages
// ---------------------------------------------------------------------------

export const roomCreatedMessageSchema = z.strictObject({
  type: z.literal('room-created'),
  protocolVersion: z.literal(PROTOCOL_VERSION),
  roomCode: roomCodeSchema,
  seat: z.literal('host'),
  sessionToken: sessionTokenSchema,
  expiresAt: timestampSchema,
})

export const roomJoinedMessageSchema = z.strictObject({
  type: z.literal('room-joined'),
  protocolVersion: z.literal(PROTOCOL_VERSION),
  roomCode: roomCodeSchema,
  seat: z.literal('guest'),
  sessionToken: sessionTokenSchema,
})

export const opponentJoinedMessageSchema = z.strictObject({
  type: z.literal('opponent-joined'),
  phase: z.literal('faction'),
})

export const factionSelectedMessageSchema = z.strictObject({
  type: z.literal('faction-selected'),
  seat: seatSchema,
  faction: factionIdSchema,
  factions: seatFactionsPartialSchema,
})

export const placementStartMessageSchema = z.strictObject({
  type: z.literal('placement-start'),
  seed: seedSchema,
  rocks: z.array(coordSchema),
  factions: seatFactionsSchema,
})

export const fleetAcceptedMessageSchema = z.strictObject({
  type: z.literal('fleet-accepted'),
  seq: seqSchema,
})

export const playerReadyMessageSchema = z.strictObject({
  type: z.literal('player-ready'),
  seat: seatSchema,
  ready: z.boolean(),
})

export const matchStartMessageSchema = z.strictObject({
  type: z.literal('match-start'),
  seed: seedSchema,
  rocks: z.array(coordSchema),
  factions: seatFactionsSchema,
  firstTurn: seatSchema,
  turnDeadline: timestampSchema,
})

export const battleEventsMessageSchema = z.strictObject({
  type: z.literal('battle-events'),
  eventId: z.number().int().min(1),
  seq: seqSchema.optional(),
  actor: seatSchema,
  events: z.array(publicBattleEventSchema).min(1),
  state: publicBattleStateSchema,
})

export const gameOverMessageSchema = z.strictObject({
  type: z.literal('game-over'),
  ...gameOverPayloadSchema.shape,
})

export const opponentDisconnectedMessageSchema = z.strictObject({
  type: z.literal('opponent-disconnected'),
  graceEndsAt: timestampSchema,
})

export const opponentReconnectedMessageSchema = z.strictObject({
  type: z.literal('opponent-reconnected'),
})

export const rematchRequestedMessageSchema = z.strictObject({
  type: z.literal('rematch-requested'),
  by: seatSchema,
})

export const rematchStartedMessageSchema = z.strictObject({
  type: z.literal('rematch-started'),
  phase: z.enum(['faction', 'placement']),
})

export const stateSyncMessageSchema = z.strictObject({
  type: z.literal('state-sync'),
  protocolVersion: z.literal(PROTOCOL_VERSION),
  roomCode: roomCodeSchema,
  seat: seatSchema,
  phase: roomPhaseSchema,
  opponentConnected: z.boolean(),
  graceEndsAt: timestampSchema.nullable(),
  factions: seatFactionsPartialSchema,
  ready: seatFlagsSchema,
  seed: seedSchema.nullable(),
  rocks: z.array(coordSchema),
  firstTurn: seatSchema.nullable(),
  battle: publicBattleStateSchema.nullable(),
  ownBoard: publicOwnBoardSchema.nullable(),
  opponentBoard: publicOpponentBoardSchema.nullable(),
  eventId: z.number().int().nonnegative(),
  lastAckSeq: z.number().int().nonnegative(),
  rematchRequested: seatFlagsSchema,
  gameOver: gameOverPayloadSchema.nullable(),
})

export const errorMessageSchema = z.strictObject({
  type: z.literal('error'),
  code: errorCodeSchema,
  message: z.string().min(1).max(256),
  seq: seqSchema.optional(),
})

export const pongMessageSchema = z.strictObject({
  type: z.literal('pong'),
  ts: timestampSchema,
  serverTime: timestampSchema,
})

/**
 * Why the server closed a room that never reached (or never left) a battle: idle past its TTL, the
 * opponent left, or the opponent's reconnect grace ran out before the battle began.
 */
export const roomClosedReasonSchema = z.enum(['expired', 'opponent-left', 'opponent-disconnected'])
export type RoomClosedReason = z.infer<typeof roomClosedReasonSchema>

export const roomClosedMessageSchema = z.strictObject({
  type: z.literal('room-closed'),
  reason: roomClosedReasonSchema,
})

export const serverMessageSchema = z.discriminatedUnion('type', [
  roomCreatedMessageSchema,
  roomJoinedMessageSchema,
  opponentJoinedMessageSchema,
  factionSelectedMessageSchema,
  placementStartMessageSchema,
  fleetAcceptedMessageSchema,
  playerReadyMessageSchema,
  matchStartMessageSchema,
  battleEventsMessageSchema,
  gameOverMessageSchema,
  opponentDisconnectedMessageSchema,
  opponentReconnectedMessageSchema,
  rematchRequestedMessageSchema,
  rematchStartedMessageSchema,
  stateSyncMessageSchema,
  errorMessageSchema,
  pongMessageSchema,
  roomClosedMessageSchema,
])
export type ServerMessage = z.infer<typeof serverMessageSchema>

// ---------------------------------------------------------------------------
// Parse helpers
// ---------------------------------------------------------------------------

export function parseClientMessage(raw: unknown) {
  return clientMessageSchema.safeParse(raw)
}

export function parseServerMessage(raw: unknown) {
  return serverMessageSchema.safeParse(raw)
}
