import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../game/game'
import { BOARD_SIZE } from '../game/types'
import {
  PROTOCOL_VERSION,
  ROOM_CODE_ALPHABET,
  battleEventsMessageSchema,
  clientMessageSchema,
  createRoomMessageSchema,
  errorCodeSchema,
  errorMessageSchema,
  factionSelectedMessageSchema,
  fireMessageSchema,
  firePowerMessageSchema,
  fleetAcceptedMessageSchema,
  gameOverMessageSchema,
  joinRoomMessageSchema,
  leaveMessageSchema,
  matchStartMessageSchema,
  opponentDisconnectedMessageSchema,
  opponentJoinedMessageSchema,
  opponentReconnectedMessageSchema,
  parseClientMessage,
  parseServerMessage,
  pingMessageSchema,
  placeFleetMessageSchema,
  placementStartMessageSchema,
  playerReadyMessageSchema,
  pongMessageSchema,
  publicBattleEventSchema,
  publicPowerEventSchema,
  publicShotEventSchema,
  publicTurnSkippedEventSchema,
  publicWormSkipEventSchema,
  publicWormStrikeEventSchema,
  publicWormWarningEventSchema,
  readyMessageSchema,
  reconnectMessageSchema,
  rematchMessageSchema,
  rematchRequestedMessageSchema,
  rematchStartedMessageSchema,
  roomCodeSchema,
  roomCreatedMessageSchema,
  roomJoinedMessageSchema,
  selectFactionMessageSchema,
  serverMessageSchema,
  stateSyncMessageSchema,
} from './protocol'
import type { ClientMessage, PublicBattleEvent, ServerMessage } from './protocol'
import type { SessionBattleEvent } from './session'

const VALID_CODE = 'K7M9PQ'
const VALID_TOKEN = 'tok_0123456789abcdef0123456789abcdef'
const NOW = 1_765_000_000_000

const SAMPLE_SHIP = {
  id: 'ornithopter',
  name: 'Ornithopter',
  size: 2,
  origin: { r: 0, c: 0 },
  orientation: 'h' as const,
}

const SAMPLE_FLEET = [
  {
    id: 'sandcrawler',
    name: 'Sandcrawler',
    size: 5,
    origin: { r: 0, c: 0 },
    orientation: 'h' as const,
  },
  { id: 'carryall', name: 'Carryall', size: 4, origin: { r: 1, c: 0 }, orientation: 'h' as const },
  {
    id: 'harvester-a',
    name: 'Spice Harvester',
    size: 3,
    origin: { r: 2, c: 0 },
    orientation: 'h' as const,
  },
  {
    id: 'harvester-b',
    name: 'Spice Harvester',
    size: 3,
    origin: { r: 3, c: 0 },
    orientation: 'h' as const,
  },
  {
    id: 'ornithopter',
    name: 'Ornithopter',
    size: 2,
    origin: { r: 4, c: 0 },
    orientation: 'h' as const,
  },
]

const SAMPLE_WORM_LINE = [
  { r: 5, c: 2 },
  { r: 5, c: 3 },
  { r: 5, c: 4 },
]

const SAMPLE_BATTLE_STATE = {
  turn: 'guest' as const,
  round: 1,
  moves: { host: 1, guest: 0 },
  charges: { host: 0, guest: 0 },
  wormSign: { host: null, guest: null },
  consecutiveSkips: { host: 0, guest: 0 },
  turnDeadline: NOW + 120_000,
}

const emptyStruckGrid = () =>
  Array.from({ length: BOARD_SIZE }, () => Array<boolean>(BOARD_SIZE).fill(false))

const emptyViewGrid = () =>
  Array.from({ length: BOARD_SIZE }, () => Array<'unknown'>(BOARD_SIZE).fill('unknown'))

describe('protocol constants and primitives', () => {
  it('uses an unambiguous room code alphabet with no 0/O or 1/I', () => {
    expect(PROTOCOL_VERSION).toBe(1)
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[0O1I]/)
    expect(roomCodeSchema.safeParse('ABCDE').success).toBe(true)
    expect(roomCodeSchema.safeParse('K7M9PQ').success).toBe(true)
    expect(roomCodeSchema.safeParse('ABCD').success).toBe(false)
    expect(roomCodeSchema.safeParse('ABCDEFG').success).toBe(false)
    expect(roomCodeSchema.safeParse('ABC0DE').success).toBe(false)
    expect(roomCodeSchema.safeParse('ABCODE').success).toBe(false)
    expect(roomCodeSchema.safeParse('ABC1DE').success).toBe(false)
    expect(roomCodeSchema.safeParse('ABCIDE').success).toBe(false)
    expect(roomCodeSchema.safeParse('abcde').success).toBe(false)
  })
})

describe('client-to-server message schemas', () => {
  const validCases: {
    name: string
    schema: { safeParse: (v: unknown) => { success: boolean } }
    valid: ClientMessage
    invalid: unknown[]
  }[] = [
    {
      name: 'create-room',
      schema: createRoomMessageSchema,
      valid: { type: 'create-room', protocolVersion: PROTOCOL_VERSION },
      invalid: [
        { type: 'create-room', protocolVersion: 99 },
        { type: 'create-room' },
        { type: 'create-room', protocolVersion: PROTOCOL_VERSION, extra: true },
      ],
    },
    {
      name: 'join-room',
      schema: joinRoomMessageSchema,
      valid: { type: 'join-room', protocolVersion: PROTOCOL_VERSION, roomCode: VALID_CODE },
      invalid: [
        { type: 'join-room', protocolVersion: PROTOCOL_VERSION, roomCode: '0O1I2' },
        { type: 'join-room', protocolVersion: 2, roomCode: VALID_CODE },
        { type: 'join-room', protocolVersion: PROTOCOL_VERSION },
      ],
    },
    {
      name: 'reconnect',
      schema: reconnectMessageSchema,
      valid: {
        type: 'reconnect',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: VALID_CODE,
        sessionToken: VALID_TOKEN,
        lastEventId: 12,
      },
      invalid: [
        {
          type: 'reconnect',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: VALID_CODE,
          sessionToken: 'short',
        },
        {
          type: 'reconnect',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: VALID_CODE,
          sessionToken: VALID_TOKEN,
          lastEventId: -1,
        },
        {
          type: 'reconnect',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: 'BAD',
          sessionToken: VALID_TOKEN,
        },
      ],
    },
    {
      name: 'select-faction',
      schema: selectFactionMessageSchema,
      valid: { type: 'select-faction', seq: 1, faction: 'fremen' },
      invalid: [
        { type: 'select-faction', seq: 0, faction: 'fremen' },
        { type: 'select-faction', seq: 1, faction: 'atreides' },
        { type: 'select-faction', seq: 1.5, faction: 'harkonnen' },
      ],
    },
    {
      name: 'place-fleet',
      schema: placeFleetMessageSchema,
      valid: { type: 'place-fleet', seq: 2, ships: SAMPLE_FLEET },
      invalid: [
        { type: 'place-fleet', seq: 2, ships: [] },
        { type: 'place-fleet', seq: 2, ships: [{ ...SAMPLE_SHIP, origin: { r: -1, c: 0 } }] },
        { type: 'place-fleet', seq: 2, ships: [{ ...SAMPLE_SHIP, orientation: 'diagonal' }] },
      ],
    },
    {
      name: 'ready',
      schema: readyMessageSchema,
      valid: { type: 'ready', seq: 3, ready: true },
      invalid: [
        { type: 'ready', seq: 3, ready: 'yes' },
        { type: 'ready', seq: 0, ready: true },
      ],
    },
    {
      name: 'fire',
      schema: fireMessageSchema,
      valid: { type: 'fire', seq: 4, coord: { r: 3, c: 7 } },
      invalid: [
        { type: 'fire', seq: 4, coord: { r: 10, c: 0 } },
        { type: 'fire', seq: 4, coord: { r: 0, c: -1 } },
        { type: 'fire', seq: 4, coord: { r: 1.2, c: 2 } },
        { type: 'fire', seq: 4, coord: { r: 1, c: 2 }, result: 'hit' },
      ],
    },
    {
      name: 'fire-power',
      schema: firePowerMessageSchema,
      valid: { type: 'fire-power', seq: 5, target: { coord: { r: 4, c: 4 }, orientation: 'v' } },
      invalid: [
        { type: 'fire-power', seq: 5, target: { coord: { r: 99, c: 0 } } },
        { type: 'fire-power', seq: 5, target: { coord: { r: 4, c: 4 }, orientation: 'x' } },
        { type: 'fire-power', seq: 0, target: { coord: { r: 4, c: 4 } } },
      ],
    },
    {
      name: 'rematch',
      schema: rematchMessageSchema,
      valid: { type: 'rematch', seq: 6 },
      invalid: [{ type: 'rematch', seq: 0 }, { type: 'rematch' }],
    },
    {
      name: 'leave',
      schema: leaveMessageSchema,
      valid: { type: 'leave', seq: 7 },
      invalid: [
        { type: 'leave', seq: -5 },
        { type: 'leave', seq: 7, reason: 'bored' },
      ],
    },
    {
      name: 'ping',
      schema: pingMessageSchema,
      valid: { type: 'ping', ts: NOW },
      invalid: [
        { type: 'ping', ts: -1 },
        { type: 'ping', ts: 'now' },
      ],
    },
  ]

  for (const tc of validCases) {
    it(`accepts valid ${tc.name} and rejects malformed input`, () => {
      expect(tc.schema.safeParse(tc.valid).success).toBe(true)
      expect(parseClientMessage(tc.valid).success).toBe(true)
      for (const bad of tc.invalid) {
        expect(tc.schema.safeParse(bad).success).toBe(false)
        expect(parseClientMessage(bad).success).toBe(false)
      }
    })
  }

  it('rejects unknown client message types and non-objects', () => {
    expect(clientMessageSchema.safeParse({ type: 'cheat' }).success).toBe(false)
    expect(parseClientMessage(null).success).toBe(false)
    expect(parseClientMessage('hello').success).toBe(false)
  })
})

describe('public battle events and hidden-information invariants', () => {
  it('accepts all valid public battle event variants', () => {
    const events: PublicBattleEvent[] = [
      { type: 'shot', by: 'host', coord: { r: 1, c: 2 }, result: 'miss', weapon: 'maula' },
      { type: 'shot', by: 'host', coord: { r: 1, c: 3 }, result: 'hit', weapon: 'maula' },
      { type: 'shot', by: 'host', coord: { r: 1, c: 4 }, result: 'rock', weapon: 'maula' },
      {
        type: 'shot',
        by: 'guest',
        coord: { r: 0, c: 1 },
        result: 'sunk',
        weapon: 'artillery',
        sunkShip: SAMPLE_SHIP,
      },
      {
        type: 'power',
        by: 'host',
        power: 'thumper',
        target: { coord: { r: 5, c: 5 } },
        area: [{ r: 5, c: 5 }],
        shots: [{ coord: { r: 5, c: 5 }, result: 'hit' }],
        sunk: [],
        landed: true,
      },
      {
        type: 'worm-warning',
        by: 'host',
        target: 'guest',
        line: SAMPLE_WORM_LINE,
      },
      {
        type: 'worm-strike',
        by: 'host',
        target: 'guest',
        line: SAMPLE_WORM_LINE,
        hits: [{ seat: 'guest', coord: { r: 5, c: 2 } }],
        marks: [
          { r: 5, c: 3 },
          { r: 5, c: 4 },
        ],
        sunk: [{ seat: 'guest', ship: SAMPLE_SHIP }],
      },
      {
        type: 'worm-skip',
        by: 'guest',
        target: 'host',
        warned: null,
      },
      {
        type: 'turn-skipped',
        seat: 'host',
        consecutiveSkips: 1,
      },
    ]

    for (const ev of events) {
      expect(publicBattleEventSchema.safeParse(ev).success).toBe(true)
    }
  })

  it('rejects unsunk opponent ship positions on shot, power, and worm-strike events', () => {
    // Non-sunk shot MUST NOT include sunkShip or an extra ship field
    expect(
      publicShotEventSchema.safeParse({
        type: 'shot',
        by: 'host',
        coord: { r: 0, c: 0 },
        result: 'hit',
        weapon: 'maula',
        sunkShip: SAMPLE_SHIP,
      }).success,
    ).toBe(false)
    expect(
      publicShotEventSchema.safeParse({
        type: 'shot',
        by: 'host',
        coord: { r: 0, c: 0 },
        result: 'hit',
        weapon: 'maula',
        ship: SAMPLE_SHIP,
      }).success,
    ).toBe(false)
    // Sunk shot MUST include sunkShip
    expect(
      publicShotEventSchema.safeParse({
        type: 'shot',
        by: 'host',
        coord: { r: 0, c: 0 },
        result: 'sunk',
        weapon: 'maula',
      }).success,
    ).toBe(false)

    // Power shots MUST NOT carry ship metadata on per-cell hits
    expect(
      publicPowerEventSchema.safeParse({
        type: 'power',
        by: 'host',
        power: 'thumper',
        target: { coord: { r: 5, c: 5 } },
        area: [{ r: 5, c: 5 }],
        shots: [{ coord: { r: 5, c: 5 }, result: 'hit', ship: SAMPLE_SHIP }],
        sunk: [],
        landed: true,
      }).success,
    ).toBe(false)

    // Worm-strike hits MUST NOT carry ship metadata
    expect(
      publicWormStrikeEventSchema.safeParse({
        type: 'worm-strike',
        by: 'host',
        target: 'guest',
        line: SAMPLE_WORM_LINE,
        hits: [{ seat: 'guest', coord: { r: 5, c: 2 }, ship: SAMPLE_SHIP }],
        marks: [],
        sunk: [],
      }).success,
    ).toBe(false)
  })

  it('rejects malformed worm and turn-skipped events', () => {
    expect(
      publicWormWarningEventSchema.safeParse({
        type: 'worm-warning',
        by: 'host',
        target: 'guest',
        line: [{ r: 0, c: 0 }],
      }).success,
    ).toBe(false)
    expect(
      publicWormSkipEventSchema.safeParse({
        type: 'worm-skip',
        by: 'host',
        target: 'guest',
        warned: [{ r: 0, c: 0 }],
      }).success,
    ).toBe(false)
    expect(
      publicTurnSkippedEventSchema.safeParse({
        type: 'turn-skipped',
        seat: 'host',
        consecutiveSkips: 4,
      }).success,
    ).toBe(false)
  })
})

describe('server-to-client message schemas', () => {
  const validGameOver = {
    type: 'game-over' as const,
    winner: 'host' as const,
    reason: 'fleet-sunk' as const,
    seed: 42,
    rocks: [{ r: 9, c: 9 }],
    factions: { host: 'fremen' as const, guest: 'harkonnen' as const },
    firstTurn: 'host' as const,
    fleets: { host: SAMPLE_FLEET, guest: SAMPLE_FLEET },
    events: [
      {
        type: 'shot' as const,
        round: 1,
        by: 'host' as const,
        coord: { r: 0, c: 0 },
        result: 'hit' as const,
      },
      {
        type: 'worm-warning' as const,
        round: 4,
        by: 'host' as const,
        target: 'guest' as const,
        line: SAMPLE_WORM_LINE,
      },
      {
        type: 'worm-strike' as const,
        round: 5,
        by: 'host' as const,
        target: 'guest' as const,
        line: SAMPLE_WORM_LINE,
        hits: [{ seat: 'guest' as const, coord: { r: 5, c: 2 } }],
        marks: [
          { r: 5, c: 3 },
          { r: 5, c: 4 },
        ],
      },
      {
        type: 'worm-skip' as const,
        round: 10,
        by: 'guest' as const,
        target: 'host' as const,
        warned: null,
      },
      {
        type: 'power' as const,
        round: 8,
        by: 'host' as const,
        power: 'thumper' as const,
        target: { coord: { r: 6, c: 6 } },
        move: 8,
        shots: [{ coord: { r: 6, c: 6 }, result: 'miss' as const }],
        landed: true,
      },
      { type: 'turn-skipped' as const, round: 9, seat: 'guest' as const, consecutiveSkips: 1 },
    ],
  }

  const validCases: {
    name: string
    schema: { safeParse: (v: unknown) => { success: boolean } }
    valid: ServerMessage
    invalid: unknown[]
  }[] = [
    {
      name: 'room-created',
      schema: roomCreatedMessageSchema,
      valid: {
        type: 'room-created',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: VALID_CODE,
        seat: 'host',
        sessionToken: VALID_TOKEN,
        expiresAt: NOW + 900_000,
      },
      invalid: [
        {
          type: 'room-created',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: VALID_CODE,
          seat: 'guest',
          sessionToken: VALID_TOKEN,
          expiresAt: NOW,
        },
        {
          type: 'room-created',
          protocolVersion: 2,
          roomCode: VALID_CODE,
          seat: 'host',
          sessionToken: VALID_TOKEN,
          expiresAt: NOW,
        },
      ],
    },
    {
      name: 'room-joined',
      schema: roomJoinedMessageSchema,
      valid: {
        type: 'room-joined',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: VALID_CODE,
        seat: 'guest',
        sessionToken: VALID_TOKEN,
      },
      invalid: [
        {
          type: 'room-joined',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: VALID_CODE,
          seat: 'host',
          sessionToken: VALID_TOKEN,
        },
        {
          type: 'room-joined',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: '00000',
          seat: 'guest',
          sessionToken: VALID_TOKEN,
        },
      ],
    },
    {
      name: 'opponent-joined',
      schema: opponentJoinedMessageSchema,
      valid: { type: 'opponent-joined', phase: 'faction' },
      invalid: [{ type: 'opponent-joined', phase: 'battle' }, { type: 'opponent-joined' }],
    },
    {
      name: 'faction-selected',
      schema: factionSelectedMessageSchema,
      valid: {
        type: 'faction-selected',
        seat: 'host',
        faction: 'fremen',
        factions: { host: 'fremen', guest: null },
      },
      invalid: [
        {
          type: 'faction-selected',
          seat: 'host',
          faction: 'corrino',
          factions: { host: 'fremen', guest: null },
        },
        {
          type: 'faction-selected',
          seat: 'spectator',
          faction: 'fremen',
          factions: { host: 'fremen', guest: null },
        },
      ],
    },
    {
      name: 'placement-start',
      schema: placementStartMessageSchema,
      valid: {
        type: 'placement-start',
        seed: 12345,
        rocks: [
          { r: 4, c: 4 },
          { r: 4, c: 5 },
        ],
        factions: { host: 'fremen', guest: 'harkonnen' },
      },
      invalid: [
        {
          type: 'placement-start',
          seed: -1,
          rocks: [],
          factions: { host: 'fremen', guest: 'harkonnen' },
        },
        {
          type: 'placement-start',
          seed: 12345,
          rocks: [{ r: 12, c: 0 }],
          factions: { host: 'fremen', guest: 'harkonnen' },
        },
      ],
    },
    {
      name: 'fleet-accepted',
      schema: fleetAcceptedMessageSchema,
      valid: { type: 'fleet-accepted', seq: 2 },
      invalid: [{ type: 'fleet-accepted', seq: 0 }, { type: 'fleet-accepted' }],
    },
    {
      name: 'player-ready',
      schema: playerReadyMessageSchema,
      valid: { type: 'player-ready', seat: 'host', ready: true },
      invalid: [
        { type: 'player-ready', seat: 'host', ready: 1 },
        { type: 'player-ready', seat: 'other', ready: true },
      ],
    },
    {
      name: 'match-start',
      schema: matchStartMessageSchema,
      valid: {
        type: 'match-start',
        seed: 98765,
        rocks: [{ r: 2, c: 3 }],
        factions: { host: 'fremen', guest: 'harkonnen' },
        firstTurn: 'guest',
        turnDeadline: NOW + 120_000,
      },
      invalid: [
        {
          type: 'match-start',
          seed: 98765,
          rocks: [],
          factions: { host: 'fremen', guest: 'harkonnen' },
          firstTurn: 'draw',
          turnDeadline: NOW,
        },
        {
          type: 'match-start',
          seed: 0x1_0000_0000,
          rocks: [],
          factions: { host: 'fremen', guest: 'harkonnen' },
          firstTurn: 'host',
          turnDeadline: NOW,
        },
      ],
    },
    {
      name: 'battle-events',
      schema: battleEventsMessageSchema,
      valid: {
        type: 'battle-events',
        eventId: 1,
        seq: 4,
        actor: 'host',
        events: [
          { type: 'shot', by: 'host', coord: { r: 0, c: 0 }, result: 'miss', weapon: 'maula' },
        ],
        state: SAMPLE_BATTLE_STATE,
      },
      invalid: [
        {
          type: 'battle-events',
          eventId: 1,
          actor: 'host',
          events: [],
          state: SAMPLE_BATTLE_STATE,
        },
        {
          type: 'battle-events',
          eventId: 0,
          actor: 'host',
          events: [
            { type: 'shot', by: 'host', coord: { r: 0, c: 0 }, result: 'miss', weapon: 'maula' },
          ],
          state: SAMPLE_BATTLE_STATE,
        },
      ],
    },
    {
      name: 'game-over',
      schema: gameOverMessageSchema,
      valid: validGameOver,
      invalid: [
        { ...validGameOver, reason: 'timeout' },
        { ...validGameOver, winner: 'ai' },
      ],
    },
    {
      name: 'opponent-disconnected',
      schema: opponentDisconnectedMessageSchema,
      valid: { type: 'opponent-disconnected', graceEndsAt: NOW + 60_000 },
      invalid: [
        { type: 'opponent-disconnected', graceEndsAt: -10 },
        { type: 'opponent-disconnected' },
      ],
    },
    {
      name: 'opponent-reconnected',
      schema: opponentReconnectedMessageSchema,
      valid: { type: 'opponent-reconnected' },
      invalid: [{ type: 'opponent-reconnected', seat: 'guest' }],
    },
    {
      name: 'rematch-requested',
      schema: rematchRequestedMessageSchema,
      valid: { type: 'rematch-requested', by: 'guest' },
      invalid: [{ type: 'rematch-requested', by: 'nobody' }, { type: 'rematch-requested' }],
    },
    {
      name: 'rematch-started',
      schema: rematchStartedMessageSchema,
      valid: { type: 'rematch-started', phase: 'faction' },
      invalid: [{ type: 'rematch-started', phase: 'battle' }, { type: 'rematch-started' }],
    },
    {
      name: 'state-sync',
      schema: stateSyncMessageSchema,
      valid: {
        type: 'state-sync',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: VALID_CODE,
        seat: 'host',
        phase: 'battle',
        opponentConnected: true,
        graceEndsAt: null,
        factions: { host: 'fremen', guest: 'harkonnen' },
        ready: { host: true, guest: true },
        seed: 42,
        rocks: [{ r: 9, c: 9 }],
        firstTurn: 'host',
        battle: SAMPLE_BATTLE_STATE,
        ownBoard: { ships: SAMPLE_FLEET, struck: emptyStruckGrid() },
        opponentBoard: {
          view: emptyViewGrid(),
          struck: emptyStruckGrid(),
          sunkShips: [],
          fleetSize: 5,
        },
        eventId: 1,
        lastAckSeq: 4,
        rematchRequested: { host: false, guest: false },
        gameOver: null,
      },
      invalid: [
        // Must reject unsunk opponent ships field on opponentBoard
        {
          type: 'state-sync',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: VALID_CODE,
          seat: 'host',
          phase: 'battle',
          opponentConnected: true,
          graceEndsAt: null,
          factions: { host: 'fremen', guest: 'harkonnen' },
          ready: { host: true, guest: true },
          seed: 42,
          rocks: [],
          firstTurn: 'host',
          battle: SAMPLE_BATTLE_STATE,
          ownBoard: { ships: SAMPLE_FLEET, struck: emptyStruckGrid() },
          opponentBoard: {
            view: emptyViewGrid(),
            struck: emptyStruckGrid(),
            sunkShips: [],
            fleetSize: 5,
            ships: SAMPLE_FLEET,
          },
          eventId: 1,
          lastAckSeq: 4,
          rematchRequested: { host: false, guest: false },
          gameOver: null,
        },
        // Must reject wrong grid dimensions
        {
          type: 'state-sync',
          protocolVersion: PROTOCOL_VERSION,
          roomCode: VALID_CODE,
          seat: 'host',
          phase: 'battle',
          opponentConnected: true,
          graceEndsAt: null,
          factions: { host: 'fremen', guest: 'harkonnen' },
          ready: { host: true, guest: true },
          seed: 42,
          rocks: [],
          firstTurn: 'host',
          battle: SAMPLE_BATTLE_STATE,
          ownBoard: { ships: SAMPLE_FLEET, struck: [[false]] },
          opponentBoard: null,
          eventId: 1,
          lastAckSeq: 4,
          rematchRequested: { host: false, guest: false },
          gameOver: null,
        },
      ],
    },
    {
      name: 'error',
      schema: errorMessageSchema,
      valid: { type: 'error', code: 'NOT_YOUR_TURN', message: 'Wait for your turn.', seq: 4 },
      invalid: [
        { type: 'error', code: 'UNKNOWN_CODE', message: 'Oops' },
        { type: 'error', code: 'NOT_YOUR_TURN', message: '' },
      ],
    },
    {
      name: 'pong',
      schema: pongMessageSchema,
      valid: { type: 'pong', ts: NOW, serverTime: NOW + 15 },
      invalid: [
        { type: 'pong', ts: NOW },
        { type: 'pong', ts: -1, serverTime: NOW },
      ],
    },
  ]

  for (const tc of validCases) {
    it(`accepts valid ${tc.name} and rejects malformed input`, () => {
      expect(tc.schema.safeParse(tc.valid).success).toBe(true)
      expect(parseServerMessage(tc.valid).success).toBe(true)
      for (const bad of tc.invalid) {
        expect(tc.schema.safeParse(bad).success).toBe(false)
        expect(parseServerMessage(bad).success).toBe(false)
      }
    })
  }

  it('rejects unknown server message types and accepts all documented error codes', () => {
    expect(serverMessageSchema.safeParse({ type: 'unknown' }).success).toBe(false)
    expect(parseServerMessage(undefined).success).toBe(false)
    for (const code of errorCodeSchema.options) {
      expect(errorMessageSchema.safeParse({ type: 'error', code, message: 'msg' }).success).toBe(
        true,
      )
    }
  })
})

describe('session type compatibility with src/game', () => {
  it('allows any GameEvent to be assigned to SessionBattleEvent', () => {
    const gameEvent: GameEvent = {
      type: 'shot',
      by: 'player',
      coord: { r: 0, c: 0 },
      result: 'hit',
      weapon: 'maula',
    }
    const sessionEvent: SessionBattleEvent = gameEvent
    expect(sessionEvent.type).toBe('shot')
  })
})

describe('room-closed message and socket URLs (server additions)', () => {
  it('accepts each close reason and rejects unknown ones', async () => {
    const { parseServerMessage } = await import('./protocol')
    for (const reason of ['expired', 'opponent-left', 'opponent-disconnected'] as const) {
      expect(parseServerMessage({ type: 'room-closed', reason }).success).toBe(true)
    }
    expect(parseServerMessage({ type: 'room-closed', reason: 'bored' }).success).toBe(false)
    expect(parseServerMessage({ type: 'room-closed', reason: 'expired', extra: 1 }).success).toBe(
      false,
    )
  })

  it('builds create and join socket URLs from a server base URL', async () => {
    const { MP_SOCKET_PATH, roomSocketUrl } = await import('./protocol')
    expect(MP_SOCKET_PATH).toBe('/ws')
    expect(roomSocketUrl('wss://mp.example.dev/')).toBe('wss://mp.example.dev/ws')
    expect(roomSocketUrl('ws://localhost:8787', 'ABCDE2')).toBe('ws://localhost:8787/ws/ABCDE2')
  })
})
