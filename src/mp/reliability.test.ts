import { describe, expect, it, vi } from 'vitest'
import { createRng, FLEET, randomFleet, rocksForSeed } from '../game'
import { createShotQueue } from '../game/shotQueue'
import type { ClientMessage, ServerMessage } from '../shared/protocol'
import { PROTOCOL_VERSION } from '../shared/protocol'
import { computeClockOffsetMs, remainingServerMs, remainingServerSeconds } from './clockSync'
import { NetworkMatchSession } from './networkSession'
import { MpRoomClient } from './roomClient'
import { isSessionInputLocked } from './sessionAdapters'
import type { SessionStorageLike } from './sessionStore'
import {
  clearRoomSession,
  loadActiveRoomSession,
  loadRoomSession,
  saveRoomSession,
} from './sessionStore'
import type { SocketLike } from './transport'

class MemoryStorage implements SessionStorageLike {
  readonly data = new Map<string, string>()
  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value)
  }
  removeItem(key: string): void {
    this.data.delete(key)
  }
}

class FakeSocket implements SocketLike {
  readyState = 0
  onopen: ((ev: unknown) => void) | null = null
  onmessage: ((ev: { data: unknown }) => void) | null = null
  onclose: ((ev: { code?: number; reason?: string }) => void) | null = null
  onerror: ((ev: unknown) => void) | null = null
  readonly sent: ClientMessage[] = []
  readonly url: string

  constructor(url: string) {
    this.url = url
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data) as ClientMessage)
  }

  close(code = 1000, reason = ''): void {
    if (this.readyState === 3) return
    this.readyState = 3
    this.onclose?.({ code, reason })
  }

  open(): void {
    this.readyState = 1
    this.onopen?.({})
  }

  receive(msg: ServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(msg) })
  }

  drop(code = 1006, reason = 'network drop'): void {
    this.readyState = 3
    this.onclose?.({ code, reason })
  }
}

const SEED = 42
const ROCKS = rocksForSeed(SEED)
const HOST_SHIPS = randomFleet(createRng(1), FLEET, ROCKS)

function emptyStruck(): boolean[][] {
  return Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => false))
}

function emptyView(): ('unknown' | 'hit' | 'miss' | 'rock' | 'sunk')[][] {
  return Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => 'unknown' as const))
}

describe('sessionStore', () => {
  it('saves and loads room-scoped session tokens and active room', () => {
    const storage = new MemoryStorage()
    saveRoomSession(
      storage,
      { roomCode: 'ABCD23', seat: 'host', sessionToken: 'tok-host-12345678' },
      1000,
    )
    saveRoomSession(
      storage,
      { roomCode: 'EFGH45', seat: 'guest', sessionToken: 'tok-guest-87654321' },
      2000,
    )

    expect(loadRoomSession(storage, 'abcd23', 3000)?.sessionToken).toBe('tok-host-12345678')
    expect(loadRoomSession(storage, 'EFGH45', 3000)?.seat).toBe('guest')
    expect(loadActiveRoomSession(storage, 3000)?.roomCode).toBe('EFGH45')
  })

  it('expires stale sessions and clears corrupt entries', () => {
    const storage = new MemoryStorage()
    saveRoomSession(
      storage,
      { roomCode: 'ABCD23', seat: 'host', sessionToken: 'tok-host-12345678' },
      1000,
    )
    expect(loadRoomSession(storage, 'ABCD23', 1000 + 60_000, 30_000)).toBeNull()
    expect(loadActiveRoomSession(storage, 1000 + 60_000, 30_000)).toBeNull()

    storage.setItem('dune-battleship:mp-session:ABCD23', '{broken json')
    expect(loadRoomSession(storage, 'ABCD23', 5000)).toBeNull()
  })

  it('clears only the targeted room and clears active key if matching', () => {
    const storage = new MemoryStorage()
    saveRoomSession(
      storage,
      { roomCode: 'ABCD23', seat: 'host', sessionToken: 'tok-host-12345678' },
      1000,
    )
    saveRoomSession(
      storage,
      { roomCode: 'EFGH45', seat: 'guest', sessionToken: 'tok-guest-87654321' },
      2000,
    )
    clearRoomSession(storage, 'EFGH45')
    expect(loadRoomSession(storage, 'EFGH45', 3000)).toBeNull()
    expect(loadActiveRoomSession(storage, 3000)).toBeNull()
    expect(loadRoomSession(storage, 'ABCD23', 3000)?.sessionToken).toBe('tok-host-12345678')
  })
})

describe('clockSync', () => {
  it('computes clock offset accounting for round-trip time', () => {
    // Client is 10_000ms behind server; RTT is 100ms.
    const offset = computeClockOffsetMs(1000, 11_050, 1100)
    expect(offset).toBe(10_000)
  })

  it('calculates remaining server deadline regardless of client clock skew', () => {
    // Client clock is 5 minutes ahead of server (offset = -300_000).
    const serverNow = 1_000_000
    const clientNow = 1_300_000
    const offset = serverNow - clientNow
    const deadline = serverNow + 45_200

    expect(remainingServerMs(deadline, offset, clientNow)).toBe(45_200)
    expect(remainingServerSeconds(deadline, offset, clientNow)).toBe(46)
    expect(remainingServerSeconds(serverNow - 500, offset, clientNow)).toBe(0)
    expect(remainingServerSeconds(null, offset, clientNow)).toBeNull()
  })
})

describe('MpRoomClient reliability', () => {
  it('persists session token, auto-reconnects with exponential backoff, and restores battle via state-sync', () => {
    vi.useFakeTimers()
    try {
      const storage = new MemoryStorage()
      const sockets: FakeSocket[] = []
      let fakeNow = 10_000
      const client = new MpRoomClient({
        socketFactory: (url) => {
          const ws = new FakeSocket(url)
          sockets.push(ws)
          return ws
        },
        storage,
        backoffBaseMs: 200,
        backoffMaxMs: 2000,
        pingIntervalMs: 0,
        now: () => fakeNow,
      })

      client.createRoom('https://mp.example.com')
      expect(sockets).toHaveLength(1)
      sockets[0]!.open()
      sockets[0]!.receive({
        type: 'room-created',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: 'ABCD23',
        seat: 'host',
        sessionToken: 'host-token-123456',
        expiresAt: fakeNow + 600_000,
      })

      // Session token is persisted scoped to the room.
      expect(loadRoomSession(storage, 'ABCD23', fakeNow)?.sessionToken).toBe('host-token-123456')

      // Advance to battle.
      sockets[0]!.receive({
        type: 'placement-start',
        factions: { host: 'fremen', guest: 'harkonnen' },
        seed: SEED,
        rocks: ROCKS,
      })
      client.submitFleetAndReady(HOST_SHIPS)
      // Double-clicking Start Battle should NOT send a second place-fleet message.
      client.submitFleetAndReady(HOST_SHIPS)
      expect(sockets[0]!.sent.filter((m) => m.type === 'place-fleet')).toHaveLength(1)

      sockets[0]!.receive({ type: 'fleet-accepted', seq: 1 })
      expect(sockets[0]!.sent.filter((m) => m.type === 'ready')).toHaveLength(1)

      sockets[0]!.receive({
        type: 'match-start',
        seed: SEED,
        rocks: ROCKS,
        factions: { host: 'fremen', guest: 'harkonnen' },
        firstTurn: 'host',
        turnDeadline: fakeNow + 60_000,
      })
      expect(client.getState().stage).toBe('battle')
      const session = client.getState().session!
      expect(session.getState().connection).toBe('connected')

      // Unexpected connection drop mid-battle.
      sockets[0]!.drop(1006, 'offline')
      expect(client.getState().connection).toBe('reconnecting')
      expect(session.getState().connection).toBe('reconnecting')
      // Firing while reconnecting must be blocked (no fire message sent).
      session.fire({ r: 0, c: 0 })
      expect(sockets[0]!.sent.filter((m) => m.type === 'fire')).toHaveLength(0)
      expect(isSessionInputLocked(createShotQueue(), 'player-turn', 'reconnecting')).toBe(true)

      // First backoff attempt after 200ms.
      vi.advanceTimersByTime(199)
      expect(sockets).toHaveLength(1)
      vi.advanceTimersByTime(1)
      expect(sockets).toHaveLength(2)
      expect(sockets[1]!.url).toContain('/ws/ABCD23')

      // Simulate second drop before open -> backoff doubles to 400ms.
      sockets[1]!.drop(1006, 'still offline')
      vi.advanceTimersByTime(399)
      expect(sockets).toHaveLength(2)
      vi.advanceTimersByTime(1)
      expect(sockets).toHaveLength(3)

      // Third socket opens and sends reconnect.
      sockets[2]!.open()
      expect(sockets[2]!.sent[0]).toMatchObject({
        type: 'reconnect',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: 'ABCD23',
        sessionToken: 'host-token-123456',
      })

      // Server responds with authoritative state-sync (turn flipped, 1 charge, 3 moves).
      sockets[2]!.receive({
        type: 'state-sync',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: 'ABCD23',
        seat: 'host',
        phase: 'battle',
        opponentConnected: true,
        graceEndsAt: null,
        factions: { host: 'fremen', guest: 'harkonnen' },
        ready: { host: true, guest: true },
        seed: SEED,
        rocks: ROCKS,
        firstTurn: 'host',
        battle: {
          turn: 'guest',
          round: 3,
          moves: { host: 3, guest: 2 },
          charges: { host: 1, guest: 0 },
          wormSign: { host: null, guest: null },
          consecutiveSkips: { host: 0, guest: 0 },
          turnDeadline: fakeNow + 60_000,
        },
        ownBoard: { ships: HOST_SHIPS, struck: emptyStruck() },
        opponentBoard: {
          view: emptyView(),
          struck: emptyStruck(),
          sunkShips: [],
          fleetSize: FLEET.length,
        },
        eventId: 5,
        lastAckSeq: 2,
        rematchRequested: { host: false, guest: false },
        gameOver: null,
      })

      expect(client.getState().connection).toBe('connected')
      expect(client.getState().session?.getState().phase).toBe('opponent-turn')
      expect(client.getState().session?.getState().charges.player).toBe(1)
      expect(client.getState().session?.getState().moves.player).toBe(3)

      fakeNow += 100
      client.dispose()
    } finally {
      vi.useRealTimers()
    }
  })

  it('restores placement after a simulated page reload via reconnectRoom', () => {
    const storage = new MemoryStorage()
    saveRoomSession(
      storage,
      { roomCode: 'WXYZ78', seat: 'guest', sessionToken: 'guest-token-999999' },
      5000,
    )
    const sockets: FakeSocket[] = []
    const client = new MpRoomClient({
      socketFactory: (url) => {
        const ws = new FakeSocket(url)
        sockets.push(ws)
        return ws
      },
      storage,
      pingIntervalMs: 0,
    })

    const saved = loadActiveRoomSession(storage, 6000)!
    expect(client.reconnectRoom('https://mp.example.com', saved.roomCode, saved.sessionToken)).toBe(
      true,
    )
    sockets[0]!.open()
    expect(sockets[0]!.sent[0]).toMatchObject({
      type: 'reconnect',
      roomCode: 'WXYZ78',
      sessionToken: 'guest-token-999999',
    })

    // Restore mid-placement with fleet already locked.
    sockets[0]!.receive({
      type: 'state-sync',
      protocolVersion: PROTOCOL_VERSION,
      roomCode: 'WXYZ78',
      seat: 'guest',
      phase: 'placement',
      opponentConnected: true,
      graceEndsAt: null,
      factions: { host: 'fremen', guest: 'harkonnen' },
      ready: { host: false, guest: true },
      seed: SEED,
      rocks: ROCKS,
      firstTurn: null,
      battle: null,
      ownBoard: { ships: HOST_SHIPS, struck: emptyStruck() },
      opponentBoard: null,
      eventId: 0,
      lastAckSeq: 1,
      rematchRequested: { host: false, guest: false },
      gameOver: null,
    })

    expect(client.getState().stage).toBe('placement')
    expect(client.getState().ready.guest).toBe(true)
    expect(client.getState().ownShips).toHaveLength(HOST_SHIPS.length)
    client.dispose()
  })

  it('does not auto-reconnect on terminal close codes and clears stored session', () => {
    vi.useFakeTimers()
    try {
      const storage = new MemoryStorage()
      const sockets: FakeSocket[] = []
      const client = new MpRoomClient({
        socketFactory: (url) => {
          const ws = new FakeSocket(url)
          sockets.push(ws)
          return ws
        },
        storage,
        backoffBaseMs: 100,
        pingIntervalMs: 0,
      })

      client.createRoom('https://mp.example.com')
      sockets[0]!.open()
      sockets[0]!.receive({
        type: 'room-created',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: 'ABCD23',
        seat: 'host',
        sessionToken: 'host-token-123456',
        expiresAt: Date.now() + 600_000,
      })

      // Server sends room-closed + close 4011.
      sockets[0]!.receive({ type: 'room-closed', reason: 'opponent-left' })
      sockets[0]!.drop(4011, 'room closed')

      vi.advanceTimersByTime(5000)
      expect(sockets).toHaveLength(1)
      expect(client.getState().stage).toBe('error')
      expect(client.getState().errorMessage).toContain('Opponent left')
      expect(loadRoomSession(storage, 'ABCD23')).toBeNull()
      client.dispose()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the finished battle session open and forwards room-closed after game over (BUG-F8-3)', () => {
    vi.useFakeTimers()
    try {
      const storage = new MemoryStorage()
      const sockets: FakeSocket[] = []
      const client = new MpRoomClient({
        socketFactory: (url) => {
          const ws = new FakeSocket(url)
          sockets.push(ws)
          return ws
        },
        storage,
        backoffBaseMs: 100,
        pingIntervalMs: 0,
      })

      client.createRoom('https://mp.example.com')
      sockets[0]!.open()
      sockets[0]!.receive({
        type: 'room-created',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: 'ABCD23',
        seat: 'host',
        sessionToken: 'host-token-123456',
        expiresAt: Date.now() + 600_000,
      })
      sockets[0]!.receive({
        type: 'match-start',
        seed: SEED,
        rocks: ROCKS,
        factions: { host: 'fremen', guest: 'harkonnen' },
        firstTurn: 'host',
        turnDeadline: Date.now() + 120_000,
      })
      sockets[0]!.receive({
        type: 'game-over',
        winner: 'host',
        reason: 'forfeit-inactivity',
        seed: SEED,
        rocks: ROCKS,
        factions: { host: 'fremen', guest: 'harkonnen' },
        firstTurn: 'host',
        fleets: { host: HOST_SHIPS, guest: HOST_SHIPS },
        events: [],
      })

      expect(client.getState().stage).toBe('battle')
      expect(client.getState().session?.getState().phase).toBe('over')

      // Loser clicks Leave on EndScreen -> server sends room-closed + close 4011.
      sockets[0]!.receive({ type: 'room-closed', reason: 'opponent-left' })
      sockets[0]!.drop(4011, 'room closed')

      vi.advanceTimersByTime(5000)
      expect(sockets).toHaveLength(1)
      expect(client.getState().stage).toBe('battle')
      expect(client.getState().session).not.toBeNull()
      expect(client.getState().session?.getState().opponentConnected).toBe(false)
      expect(client.getState().session?.getState().roomClosedReason).toBe('opponent-left')
      expect(loadRoomSession(storage, 'ABCD23')).toBeNull()
      client.dispose()
    } finally {
      vi.useRealTimers()
    }
  })

  it('tracks server clock offset from ping/pong and opponent disconnect grace window', () => {
    vi.useFakeTimers()
    try {
      let fakeNow = 100_000
      const sockets: FakeSocket[] = []
      const client = new MpRoomClient({
        socketFactory: (url) => {
          const ws = new FakeSocket(url)
          sockets.push(ws)
          return ws
        },
        storage: new MemoryStorage(),
        pingIntervalMs: 5000,
        now: () => fakeNow,
      })

      client.createRoom('https://mp.example.com')
      sockets[0]!.open()
      sockets[0]!.receive({
        type: 'room-created',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: 'ABCD23',
        seat: 'host',
        sessionToken: 'host-token-123456',
        expiresAt: fakeNow + 600_000,
      })

      // Advance so periodic ping fires.
      fakeNow += 5000
      vi.advanceTimersByTime(5000)
      const pings = sockets[0]!.sent.filter((m) => m.type === 'ping')
      const ping = pings[pings.length - 1]
      expect(ping).toBeDefined()

      // Pong arrives 40ms later; server clock is 30_000ms ahead of client.
      fakeNow += 40
      sockets[0]!.receive({
        type: 'pong',
        ts: ping!.type === 'ping' ? ping!.ts : 0,
        serverTime: fakeNow - 20 + 30_000,
      })
      expect(client.getState().clockOffsetMs).toBe(30_000)

      // Opponent disconnects with 60s server deadline.
      const graceEndsAt = fakeNow + 30_000 + 60_000
      sockets[0]!.receive({ type: 'opponent-disconnected', graceEndsAt })
      expect(client.getState().opponentConnected).toBe(false)
      expect(client.getState().graceEndsAt).toBe(graceEndsAt)
      expect(remainingServerSeconds(graceEndsAt, client.getState().clockOffsetMs, fakeNow)).toBe(60)

      // Opponent reconnects.
      sockets[0]!.receive({ type: 'opponent-reconnected' })
      expect(client.getState().opponentConnected).toBe(true)
      expect(client.getState().graceEndsAt).toBeNull()
      client.dispose()
    } finally {
      vi.useRealTimers()
    }
  })

  it('NetworkMatchSession.fromStateSync reconstructs hit/miss/sunk/worm state accurately', () => {
    const ownStruck = emptyStruck()
    ownStruck[0]![0] = true
    const oppView = emptyView()
    oppView[1]![2] = 'hit'
    oppView[1]![3] = 'miss'
    const oppStruck = emptyStruck()
    oppStruck[1]![2] = true
    oppStruck[1]![3] = true

    const session = NetworkMatchSession.fromStateSync(
      {
        type: 'state-sync',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: 'ABCD23',
        seat: 'host',
        phase: 'battle',
        opponentConnected: true,
        graceEndsAt: null,
        factions: { host: 'fremen', guest: 'harkonnen' },
        ready: { host: true, guest: true },
        seed: SEED,
        rocks: ROCKS,
        firstTurn: 'host',
        battle: {
          turn: 'host',
          round: 4,
          moves: { host: 4, guest: 3 },
          charges: { host: 1, guest: 0 },
          wormSign: {
            host: [
              { r: 2, c: 0 },
              { r: 2, c: 1 },
            ],
            guest: [
              { r: 5, c: 0 },
              { r: 5, c: 1 },
            ],
          },
          consecutiveSkips: { host: 0, guest: 0 },
          turnDeadline: 90_000,
        },
        ownBoard: { ships: HOST_SHIPS, struck: ownStruck },
        opponentBoard: {
          view: oppView,
          struck: oppStruck,
          sunkShips: [],
          fleetSize: FLEET.length,
        },
        eventId: 7,
        lastAckSeq: 4,
        rematchRequested: { host: false, guest: false },
        gameOver: null,
      },
      { sessionToken: 'tok-host-123456', send: () => true, nextSeq: () => 1 },
    )
    expect(session).not.toBeNull()

    const st = session!.getState()
    expect(st.phase).toBe('player-turn')
    expect(st.ownBoard.struck[0]![0]).toBe(true)
    expect(st.opponentBoard.view[1]![2]).toBe('hit')
    expect(st.opponentBoard.struck[1]![2]).toBe(true)
    expect(st.opponentBoard.view[1]![3]).toBe('miss')
    expect(st.charges.player).toBe(1)
    expect(st.moves.player).toBe(4)
    expect(st.wormSign.player).toEqual([
      { r: 2, c: 0 },
      { r: 2, c: 1 },
    ])
    expect(st.wormSign.ai).toEqual([
      { r: 5, c: 0 },
      { r: 5, c: 1 },
    ])
    expect(session!.getLastEventId()).toBe(7)
  })
})
