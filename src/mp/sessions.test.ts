import { describe, expect, it } from 'vitest'
import { createRng, FLEET, randomFleet, rocksForSeed } from '../game'
import type { ClientMessage, GameOverPayload, ServerMessage } from '../shared/protocol'
import type { MatchSessionEvent } from '../shared/session'
import { LocalMatchSession } from './localSession'
import { NetworkMatchSession } from './networkSession'
import { replayMultiplayerMatch } from './replay'
import { MpRoomClient } from './roomClient'
import type { SocketLike } from './transport'
import { SOCKET_OPEN } from './transport'

const SEED = 17
const ROCKS = rocksForSeed(SEED)
const HOST_FLEET = randomFleet(createRng(101), FLEET, ROCKS)
const GUEST_FLEET = randomFleet(createRng(202), FLEET, ROCKS)

class FakeSocket implements SocketLike {
  readyState = 0
  sent: ClientMessage[] = []
  closed = false
  onopen: ((ev: unknown) => void) | null = null
  onmessage: ((ev: { data: unknown }) => void) | null = null
  onerror: ((ev: unknown) => void) | null = null
  onclose: ((ev: { code?: number; reason?: string }) => void) | null = null

  open() {
    this.readyState = SOCKET_OPEN
    this.onopen?.({})
  }

  receive(msg: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(msg) })
  }

  fail() {
    this.onerror?.({})
  }

  send(data: string) {
    this.sent.push(JSON.parse(data) as ClientMessage)
  }

  close() {
    this.readyState = 3
    this.closed = true
    this.onclose?.({ code: 1000 })
  }
}

describe('LocalMatchSession', () => {
  it('runs a turn through MatchSession without leaking unsunk AI ships', () => {
    const session = new LocalMatchSession({
      playerShips: HOST_FLEET,
      difficulty: 'easy',
      seed: SEED,
      playerFaction: 'fremen',
      aiSeed: 99,
    })
    const events: MatchSessionEvent[] = []
    session.subscribe((e) => events.push(e))

    expect(session.mode).toBe('local')
    expect(session.getState().phase).toBe('player-turn')
    expect(session.getState().opponentBoard.sunkShips).toHaveLength(0)
    expect(session.getState().opponentBoard.fleetSize).toBe(5)

    // Pick a non-rock cell to fire at.
    const rockSet = new Set(ROCKS.map(({ r, c }) => `${r},${c}`))
    const target = { r: 0, c: 0 }
    while (rockSet.has(`${target.r},${target.c}`)) target.c++

    session.fire(target)
    expect(session.getState().phase).toBe('opponent-turn')
    expect(events.some((e) => e.type === 'battle-events')).toBe(true)

    // Out-of-turn fire is rejected.
    session.fire({ r: 9, c: 9 })
    expect(events.at(-1)?.type).toBe('action-rejected')

    // AI steps and returns turn to player.
    session.stepAiNow()
    expect(['player-turn', 'over']).toContain(session.getState().phase)
    session.dispose()
  })
})

describe('NetworkMatchSession', () => {
  it('sends wire commands, applies battle events, deduplicates eventId, and handles game-over', () => {
    const sent: ClientMessage[] = []
    let seq = 0
    const session = new NetworkMatchSession({
      roomCode: 'K7M9PQ',
      seat: 'host',
      sessionToken: 'tok_0123456789abcdef0123456789abcdef',
      seed: SEED,
      rocks: ROCKS,
      factions: { host: 'fremen', guest: 'harkonnen' },
      firstTurn: 'host',
      turnDeadline: Date.now() + 120_000,
      ownShips: HOST_FLEET,
      send: (m) => {
        sent.push(m)
        return true
      },
      nextSeq: () => ++seq,
    })

    const received: MatchSessionEvent[] = []
    session.subscribe((e) => received.push(e))

    expect(session.getState().phase).toBe('player-turn')
    session.fire({ r: 0, c: 0 })
    expect(sent).toEqual([{ type: 'fire', seq: 1, coord: { r: 0, c: 0 } }])

    const battleMsg: ServerMessage = {
      type: 'battle-events',
      eventId: 1,
      seq: 1,
      actor: 'host',
      events: [
        {
          type: 'shot',
          by: 'host',
          coord: { r: 0, c: 0 },
          result: 'hit',
          weapon: 'maula',
        },
      ],
      state: {
        turn: 'guest',
        round: 1,
        moves: { host: 1, guest: 0 },
        charges: { host: 0, guest: 0 },
        wormSign: { host: null, guest: null },
        consecutiveSkips: { host: 0, guest: 0 },
        turnDeadline: Date.now() + 120_000,
      },
    }
    session.handleServerMessage(battleMsg)
    expect(session.getState().phase).toBe('opponent-turn')
    expect(session.getState().opponentBoard.view[0]?.[0]).toBe('hit')

    // Duplicate eventId is ignored.
    const countBefore = received.length
    session.handleServerMessage(battleMsg)
    expect(received.length).toBe(countBefore)

    // Firing during opponent's turn is rejected locally without sending over wire.
    session.fire({ r: 0, c: 1 })
    expect(sent).toHaveLength(1)
    expect(received.at(-1)).toMatchObject({ type: 'action-rejected', code: 'NOT_YOUR_TURN' })

    // Opponent disconnect / reconnect events update presence.
    session.handleServerMessage({ type: 'opponent-disconnected', graceEndsAt: Date.now() + 60_000 })
    expect(session.getState().opponentConnected).toBe(false)
    session.handleServerMessage({ type: 'opponent-reconnected' })
    expect(session.getState().opponentConnected).toBe(true)

    // Game-over populates winner, reason, and matchRecord.
    session.handleServerMessage({
      type: 'game-over',
      winner: 'host',
      reason: 'forfeit-disconnect',
      seed: SEED,
      rocks: ROCKS,
      factions: { host: 'fremen', guest: 'harkonnen' },
      firstTurn: 'host',
      fleets: { host: HOST_FLEET, guest: GUEST_FLEET },
      events: [{ type: 'shot', round: 1, by: 'host', coord: { r: 0, c: 0 }, result: 'hit' }],
    })
    expect(session.getState().phase).toBe('over')
    expect(session.getState().winner).toBe('player')
    expect(session.getState().gameOverReason).toBe('forfeit-disconnect')
    expect(session.getState().matchRecord).not.toBeNull()

    session.requestRematch()
    expect(sent.at(-1)).toMatchObject({ type: 'rematch' })
    session.leave()
    expect(sent.at(-1)).toMatchObject({ type: 'leave' })
    session.dispose()
  })

  it('handles room-closed after game-over by recording opponent-left and disconnecting (BUG-F8-3)', () => {
    const sent: ClientMessage[] = []
    let seq = 0
    const session = new NetworkMatchSession({
      roomCode: 'K7M9PQ',
      seat: 'host',
      sessionToken: 'tok_0123456789abcdef0123456789abcdef',
      seed: SEED,
      rocks: ROCKS,
      factions: { host: 'fremen', guest: 'harkonnen' },
      firstTurn: 'host',
      turnDeadline: null,
      ownShips: HOST_FLEET,
      send: (m) => {
        sent.push(m)
        return true
      },
      nextSeq: () => ++seq,
    })

    const received: MatchSessionEvent[] = []
    session.subscribe((ev) => received.push(ev))

    session.handleServerMessage({
      type: 'game-over',
      winner: 'host',
      reason: 'forfeit-inactivity',
      seed: SEED,
      rocks: ROCKS,
      factions: { host: 'fremen', guest: 'harkonnen' },
      firstTurn: 'host',
      fleets: { host: HOST_FLEET, guest: GUEST_FLEET },
      events: [],
    })
    expect(session.getState().phase).toBe('over')
    expect(session.getState().opponentConnected).toBe(true)

    session.handleServerMessage({ type: 'room-closed', reason: 'opponent-left' })
    expect(session.getState().opponentConnected).toBe(false)
    expect(session.getState().connection).toBe('disconnected')
    expect(session.getState().roomClosedReason).toBe('opponent-left')
    expect(received.some((e) => e.type === 'opponent-presence' && !e.connected)).toBe(true)
    session.dispose()
  })
})

describe('MpRoomClient', () => {
  it('walks through create -> waiting -> faction -> placement -> ready -> battle', () => {
    let sock!: FakeSocket
    const client = new MpRoomClient({
      socketFactory: () => {
        sock = new FakeSocket()
        return sock
      },
    })

    client.createRoom('https://mp.example.com')
    expect(client.getState().stage).toBe('connecting')

    sock.open()
    expect(sock.sent[0]).toEqual({ type: 'create-room', protocolVersion: 1 })

    sock.receive({
      type: 'room-created',
      protocolVersion: 1,
      roomCode: 'K7M9PQ',
      seat: 'host',
      sessionToken: 'tok_0123456789abcdef0123456789abcdef',
      expiresAt: Date.now() + 900_000,
    })
    expect(client.getState().stage).toBe('waiting')
    expect(client.getState().roomCode).toBe('K7M9PQ')

    sock.receive({ type: 'opponent-joined', phase: 'faction' })
    expect(client.getState().stage).toBe('faction')
    expect(client.getState().announcement).toBe('Opponent joined')

    client.selectFaction('fremen')
    expect(sock.sent.at(-1)).toMatchObject({ type: 'select-faction', faction: 'fremen' })

    sock.receive({
      type: 'placement-start',
      seed: SEED,
      rocks: ROCKS,
      factions: { host: 'fremen', guest: 'harkonnen' },
    })
    expect(client.getState().stage).toBe('placement')

    client.submitFleetAndReady(HOST_FLEET)
    expect(sock.sent.at(-1)).toMatchObject({ type: 'place-fleet' })

    sock.receive({ type: 'fleet-accepted', seq: 2 })
    expect(sock.sent.at(-1)).toMatchObject({ type: 'ready', ready: true })

    sock.receive({ type: 'player-ready', seat: 'host', ready: true })
    expect(client.getState().ready.host).toBe(true)
    expect(client.getState().ready.guest).toBe(false)

    sock.receive({
      type: 'match-start',
      seed: SEED,
      rocks: ROCKS,
      factions: { host: 'fremen', guest: 'harkonnen' },
      firstTurn: 'guest',
      turnDeadline: Date.now() + 120_000,
    })
    expect(client.getState().stage).toBe('battle')
    expect(client.getState().session?.getState().phase).toBe('opponent-turn')

    client.dispose()
  })

  it('surfaces room-full, expired-room, and connection failure errors cleanly', () => {
    let sock!: FakeSocket
    const client = new MpRoomClient({
      socketFactory: () => {
        sock = new FakeSocket()
        return sock
      },
    })

    // Room full
    client.joinRoom('https://mp.example.com', 'k7m9pq')
    sock.open()
    sock.receive({ type: 'error', code: 'ROOM_FULL', message: 'Room is full' })
    expect(client.getState().stage).toBe('error')
    expect(client.getState().errorCode).toBe('ROOM_FULL')
    expect(client.getState().errorMessage).toMatch(/full/i)

    // Expired room
    client.joinRoom('https://mp.example.com', 'k7m9pq')
    sock.open()
    sock.receive({ type: 'error', code: 'ROOM_NOT_FOUND', message: 'Room expired' })
    expect(client.getState().errorCode).toBe('ROOM_EXPIRED')
    expect(client.getState().errorMessage).toMatch(/expired/i)

    // Connection failure
    client.joinRoom('https://mp.example.com', 'k7m9pq')
    sock.fail()
    expect(client.getState().stage).toBe('error')
    expect(client.getState().errorCode).toBe('CONNECTION_FAILED')
    expect(client.getState().errorMessage).toMatch(/connect/i)

    client.dispose()
  })
})

describe('replayMultiplayerMatch', () => {
  it('replays a finished multiplayer match from GameOverPayload and verifies shot outcomes', () => {
    const guestShip = GUEST_FLEET[0]!
    const payload: GameOverPayload = {
      winner: 'host',
      reason: 'opponent-left',
      seed: SEED,
      rocks: ROCKS,
      factions: { host: 'fremen', guest: 'harkonnen' },
      firstTurn: 'host',
      fleets: { host: HOST_FLEET, guest: GUEST_FLEET },
      events: [
        {
          type: 'shot',
          round: 1,
          by: 'host',
          coord: guestShip.origin,
          result: 'hit',
        },
      ],
    }

    const res = replayMultiplayerMatch(payload, 'host')
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.winner).toBe('player')
      expect(res.steps).toHaveLength(2)
      expect(res.opponentBoard.struck[guestShip.origin.r]?.[guestShip.origin.c]).toBe(true)
      expect(res.record.fleets.player).toEqual(HOST_FLEET)
      expect(res.record.fleets.ai).toEqual(GUEST_FLEET)
    }

    // Tampered shot result fails replay verification.
    const tampered: GameOverPayload = {
      ...payload,
      events: [{ type: 'shot', round: 1, by: 'host', coord: guestShip.origin, result: 'miss' }],
    }
    const bad = replayMultiplayerMatch(tampered, 'host')
    expect(bad.ok).toBe(false)
  })
})
