import { describe, expect, it } from 'vitest'
import { createRng } from '../../src/game/rng'
import { PROTOCOL_VERSION, parseServerMessage } from '../../src/shared/protocol'
import type { Seat } from '../../src/shared/protocol'
import { CLOSE } from '../src/room'
import { T0, Table, currentTurn, fleetFor, startMatch } from './harness'

const create = { type: 'create-room', protocolVersion: PROTOCOL_VERSION }
const join = (code: string) => ({
  type: 'join-room',
  protocolVersion: PROTOCOL_VERSION,
  roomCode: code,
})

function lobby(t = new Table()) {
  const host = t.connect('create')
  t.send(host, create)
  const guest = t.connect('join')
  t.send(guest, join(t.code))
  return { t, host, guest }
}

/** A cell the given seat has not fired at yet on the board it attacks. */
function freshTarget(t: Table, seat: Seat): { r: number; c: number } {
  const g = t.engine.snapshot().game!
  const board = seat === 'host' ? g.ai : g.player
  for (let r = 0; r < 10; r++)
    for (let c = 0; c < 10; c++) if (!board.struck[r]![c]) return { r, c }
  throw new Error('board full')
}

describe('room state machine', () => {
  it('walks waiting → faction → placement → battle and sends each seat a token', () => {
    const t = new Table()
    const host = t.connect('create')
    t.send(host, create)
    expect(t.engine.phase).toBe('waiting')
    const created = t.last(host, 'room-created')!
    expect(created).toMatchObject({
      roomCode: t.code,
      seat: 'host',
      expiresAt: T0 + 15 * 60 * 1000,
    })
    const guest = t.connect('join')
    t.send(guest, join(t.code))
    expect(t.engine.phase).toBe('faction')
    expect(t.last(guest, 'room-joined')!.sessionToken).not.toBe(created.sessionToken)
    expect(t.last(host, 'opponent-joined')).toEqual({ type: 'opponent-joined', phase: 'faction' })

    t.send(host, { type: 'select-faction', seq: 1, faction: 'harkonnen' })
    t.send(guest, { type: 'select-faction', seq: 1, faction: 'fremen' })
    expect(t.engine.phase).toBe('placement')
    const start = t.last(guest, 'placement-start')!
    expect(t.last(host, 'placement-start')).toEqual(start)
    expect(start.factions).toEqual({ host: 'harkonnen', guest: 'fremen' })

    const rng = createRng(1)
    t.send(host, { type: 'place-fleet', seq: 2, ships: fleetFor(rng, start.rocks) })
    expect(t.last(host, 'fleet-accepted')).toEqual({ type: 'fleet-accepted', seq: 2 })
    t.send(host, { type: 'ready', seq: 3, ready: true })
    expect(t.engine.phase).toBe('placement')
    expect(t.last(guest, 'player-ready')).toEqual({
      type: 'player-ready',
      seat: 'host',
      ready: true,
    })
    t.send(guest, { type: 'place-fleet', seq: 2, ships: fleetFor(rng, start.rocks) })
    t.send(guest, { type: 'ready', seq: 3, ready: true })
    expect(t.engine.phase).toBe('battle')
    const ms = t.last(host, 'match-start')!
    expect(t.last(guest, 'match-start')).toEqual(ms)
    expect(ms.seed).toBe(start.seed)
    expect(ms.rocks).toEqual(start.rocks)
    expect(ms.turnDeadline).toBe(T0 + 120_000)
  })

  it('rejects messages that do not fit the current phase', () => {
    const { t, host, guest } = lobby()
    t.send(host, { type: 'fire', seq: 1, coord: { r: 0, c: 0 } })
    t.send(host, { type: 'ready', seq: 2, ready: true })
    t.send(host, { type: 'place-fleet', seq: 3, ships: fleetFor(createRng(1), []) })
    t.send(guest, { type: 'rematch', seq: 1 })
    expect(t.errors(host)).toEqual(['INVALID_STATE', 'INVALID_STATE', 'INVALID_STATE'])
    expect(t.errors(guest)).toEqual(['INVALID_STATE'])
    const unseated = t.connect('join')
    t.send(unseated, { type: 'fire', seq: 1, coord: { r: 0, c: 0 } })
    expect(t.errors(unseated)).toEqual(['INVALID_STATE'])
  })

  it('only the create socket may create, and a room seats two players at most', () => {
    const t = new Table()
    const host = t.connect('create')
    const sneaky = t.connect('join')
    t.send(sneaky, create)
    expect(t.errors(sneaky)).toEqual(['INVALID_STATE'])
    t.send(host, create)
    t.send(host, create)
    expect(t.errors(host)).toEqual(['INVALID_STATE'])
    const guest = t.connect('join')
    t.send(guest, join(t.code))
    const third = t.connect('join')
    t.send(third, join(t.code))
    expect(t.errors(third)).toEqual(['ROOM_FULL'])
    expect(t.closes.get(third)).toBe(CLOSE.full)
    const lost = t.connect('join')
    t.send(lost, join('ZZZZZZ'))
    expect(t.errors(lost)).toEqual(['ROOM_NOT_FOUND'])
    expect(() => t.connect('create')).toThrow('code in use')
  })

  it('only reserves a well-formed room code', () => {
    expect(new Table().engine.reserve('ROOM42', T0)).toBe(false)
    expect(new Table().engine.reserve('abcde', T0)).toBe(false)
    expect(new Table().engine.reserve('ABCDE', T0)).toBe(true)
  })

  it('a join to a room nobody created is not found', () => {
    const t = new Table()
    const c = t.connect('join')
    t.send(c, join(t.code))
    expect(t.errors(c)).toEqual(['ROOM_NOT_FOUND'])
    expect(t.closes.get(c)).toBe(CLOSE.notFound)
  })
})

describe('factions', () => {
  it('the host picks first, and the guest cannot take the same faction', () => {
    const { t, host, guest } = lobby()
    t.send(guest, { type: 'select-faction', seq: 1, faction: 'fremen' })
    expect(t.errors(guest)).toEqual(['HOST_PICKS_FIRST'])
    t.send(host, { type: 'select-faction', seq: 1, faction: 'fremen' })
    expect(t.last(guest, 'faction-selected')).toMatchObject({
      seat: 'host',
      factions: { host: 'fremen', guest: null },
    })
    t.send(guest, { type: 'select-faction', seq: 2, faction: 'fremen' })
    expect(t.errors(guest)).toEqual(['HOST_PICKS_FIRST', 'FACTION_TAKEN'])
    t.send(host, { type: 'select-faction', seq: 2, faction: 'harkonnen' })
    expect(t.errors(host)).toEqual(['INVALID_STATE'])
    t.send(guest, { type: 'select-faction', seq: 3, faction: 'harkonnen' })
    expect(t.engine.phase).toBe('placement')
  })
})

describe('placement', () => {
  function placing() {
    const l = lobby()
    l.t.send(l.host, { type: 'select-faction', seq: 1, faction: 'fremen' })
    l.t.send(l.guest, { type: 'select-faction', seq: 1, faction: 'harkonnen' })
    return { ...l, rocks: l.t.last(l.host, 'placement-start')!.rocks }
  }

  it('rejects cheating fleets: overlap, off the board, on a rock, short or forged ships', () => {
    const { t, host, rocks } = placing()
    const good = fleetFor(createRng(3), rocks)
    const overlap = good.map((s, i) =>
      i === 1 ? { ...s, origin: good[0]!.origin, orientation: good[0]!.orientation } : s,
    )
    const offBoard = good.map((s, i) =>
      i === 0 ? { ...s, origin: { r: 9, c: 9 }, orientation: 'h' as const } : s,
    )
    const onRock = rocks.length
      ? good.map((s, i) => (i === 4 ? { ...s, origin: rocks[0]!, orientation: 'h' as const } : s))
      : null
    const tiny = good.map((s, i) => (i === 0 ? { ...s, size: 1 } : s))
    let seq = 2
    for (const ships of [overlap, offBoard, tiny, good.slice(0, 4), ...(onRock ? [onRock] : [])]) {
      t.send(host, { type: 'place-fleet', seq: seq++, ships })
    }
    expect(t.errors(host).every((e) => e === 'INVALID_FLEET')).toBe(true)
    expect(t.errors(host).length).toBe(onRock ? 5 : 4)
    t.send(host, { type: 'ready', seq: seq++, ready: true })
    expect(t.errors(host).at(-1)).toBe('FLEET_NOT_PLACED')
    t.send(host, { type: 'place-fleet', seq, ships: good })
    expect(t.last(host, 'fleet-accepted')).toBeDefined()
    expect(t.engine.snapshot().seats.host!.fleet).toHaveLength(5)
  })

  it('a ready player must cancel before moving ships, and un-ready is shared', () => {
    const { t, host, guest, rocks } = placing()
    const rng = createRng(4)
    t.send(host, { type: 'place-fleet', seq: 2, ships: fleetFor(rng, rocks) })
    t.send(host, { type: 'ready', seq: 3, ready: true })
    t.send(host, { type: 'place-fleet', seq: 4, ships: fleetFor(rng, rocks) })
    expect(t.errors(host)).toEqual(['INVALID_STATE'])
    t.send(host, { type: 'ready', seq: 5, ready: false })
    expect(t.last(guest, 'player-ready')).toEqual({
      type: 'player-ready',
      seat: 'host',
      ready: false,
    })
    t.send(host, { type: 'place-fleet', seq: 6, ships: fleetFor(rng, rocks) })
    expect(t.errors(host)).toEqual(['INVALID_STATE'])
  })

  it("never shows a player the opponent's fleet during placement", () => {
    const { t, host, guest, rocks } = placing()
    const rng = createRng(5)
    t.send(host, { type: 'place-fleet', seq: 2, ships: fleetFor(rng, rocks) })
    t.send(host, { type: 'ready', seq: 3, ready: true })
    expect(t.messages(guest).some((m) => m.type === 'fleet-accepted')).toBe(false)
    const sync = t.engine.stateSync('guest')
    expect(sync.type === 'state-sync' && sync.ownBoard).toBeNull()
    expect(JSON.stringify(t.messages(guest))).not.toContain('origin')
  })
})

describe('battle: turns, duplicates, ordering', () => {
  it('enforces turn order and rejects duplicate shots', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    const { host, guest } = startMatch(t)
    t.send(guest, { type: 'fire', seq: 4, coord: { r: 0, c: 0 } })
    expect(t.errors(guest)).toEqual(['NOT_YOUR_TURN'])
    const target = freshTarget(t, 'host')
    t.send(host, { type: 'fire', seq: 4, coord: target })
    const ev = t.last(guest, 'battle-events')!
    expect(ev).toMatchObject({ eventId: 1, seq: 4, actor: 'host' })
    expect(ev.events[0]).toMatchObject({ type: 'shot', by: 'host', coord: target })
    expect(t.last(host, 'battle-events')).toEqual(ev)
    expect(currentTurn(t, host)).toBe('guest')
    t.send(host, { type: 'fire', seq: 5, coord: freshTarget(t, 'host') })
    expect(t.errors(host)).toEqual(['NOT_YOUR_TURN'])
    t.send(guest, { type: 'fire', seq: 5, coord: freshTarget(t, 'guest') })
    t.send(host, { type: 'fire', seq: 6, coord: target })
    expect(t.errors(host)).toEqual(['NOT_YOUR_TURN', 'ALREADY_STRUCK'])
    expect(currentTurn(t, host)).toBe('host')
  })

  it('ignores a resent action and rejects a stale one', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    const { host, guest } = startMatch(t)
    const shot = { type: 'fire', seq: 4, coord: freshTarget(t, 'host') }
    t.send(host, shot)
    const before = t.messages(guest).length
    expect(t.send(host, shot)).toEqual([])
    expect(t.messages(guest).length).toBe(before)
    t.send(guest, { type: 'fire', seq: 4, coord: freshTarget(t, 'guest') })
    t.send(host, { type: 'fire', seq: 2, coord: freshTarget(t, 'host') })
    expect(t.errors(host)).toEqual(['STALE_SEQUENCE'])
    expect(t.engine.snapshot().game!.moves).toEqual({ player: 1, ai: 1 })
  })

  it('rejects a special with no charge and validates its target', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    const { host } = startMatch(t)
    t.send(host, { type: 'fire-power', seq: 4, target: { coord: { r: 4, c: 4 } } })
    expect(t.errors(host)).toEqual(['POWER_LOCKED'])
  })

  it('keeps sending public state the clients can render', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'guest' } })
    const { host, guest } = startMatch(t)
    expect(currentTurn(t, host)).toBe('guest')
    t.send(guest, { type: 'fire', seq: 4, coord: freshTarget(t, 'guest') })
    const st = t.last(host, 'battle-events')!.state
    expect(st).toMatchObject({ turn: 'host', moves: { host: 0, guest: 1 } })
  })
})

describe('hidden information', () => {
  it('no message reveals an afloat opponent ship before game over, but game-over has both fleets', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    const { host, guest } = startMatch(t)
    // The harness throws on any leak; sweep the host across the guest board until the end.
    const seq: Record<Seat, number> = { host: 3, guest: 3 }
    for (let i = 0; i < 400 && t.engine.phase === 'battle'; i++) {
      const seat = currentTurn(t, host)!
      const conn = seat === 'host' ? host : guest
      t.send(conn, { type: 'fire', seq: ++seq[seat], coord: freshTarget(t, seat) })
      for (const c of [host, guest]) t.send(c, { type: 'ping', ts: i })
      t.advance(1000)
    }
    expect(t.engine.phase).toBe('finished')
    const over = t.last(guest, 'game-over')!
    expect(over.fleets.host).toHaveLength(5)
    expect(over.fleets.guest).toHaveLength(5)
    expect(over.events.length).toBeGreaterThan(0)
  })

  it('state-sync mid-battle has the own fleet and only sunk opponent ships', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    startMatch(t)
    const sync = t.engine.stateSync('guest')
    if (sync.type !== 'state-sync') throw new Error('expected state-sync')
    expect(sync.ownBoard!.ships).toHaveLength(5)
    expect(sync.opponentBoard!.sunkShips).toEqual([])
    expect(sync.opponentBoard!.fleetSize).toBe(5)
    expect(parseServerMessage(sync).success).toBe(true)
  })
})

describe('inactivity and forfeits', () => {
  it('skips a turn after 120 s and forfeits after three skips in a row', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    const { host, guest } = startMatch(t)
    t.advance(119_999)
    expect(currentTurn(t, host)).toBe('host')
    t.advance(1)
    const skip = t.last(guest, 'battle-events')!
    expect(skip.events).toEqual([{ type: 'turn-skipped', seat: 'host', consecutiveSkips: 1 }])
    expect(skip.state.turn).toBe('guest')
    // The guest keeps playing; the host keeps idling.
    let gseq = 3
    for (let i = 0; i < 2; i++) {
      t.send(guest, { type: 'fire', seq: ++gseq, coord: freshTarget(t, 'guest') })
      t.advance(120_000)
    }
    const over = t.last(host, 'game-over')!
    expect(over).toMatchObject({ winner: 'guest', reason: 'forfeit-inactivity' })
    expect(over.events.filter((e) => e.type === 'turn-skipped')).toHaveLength(3)
    expect(t.engine.phase).toBe('finished')
  })

  it('a move resets the skip counter', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    const { host, guest } = startMatch(t)
    let h = 3
    let g = 3
    for (let i = 0; i < 4; i++) {
      t.advance(120_000) // host skips
      t.send(guest, { type: 'fire', seq: ++g, coord: freshTarget(t, 'guest') })
      if (i % 2 === 1) {
        t.send(host, { type: 'fire', seq: ++h, coord: freshTarget(t, 'host') })
        t.send(guest, { type: 'fire', seq: ++g, coord: freshTarget(t, 'guest') })
      }
    }
    expect(t.engine.phase).toBe('battle')
    expect(t.last(host, 'battle-events')!.state.consecutiveSkips.host).toBeLessThan(3)
  })

  it('holds a dropped seat for 60 s, allows a reconnect, then awards the win by forfeit', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    const { host, guest } = startMatch(t)
    const token = t.engine.snapshot().seats.guest!.token
    t.drop(guest)
    expect(t.last(host, 'opponent-disconnected')).toEqual({
      type: 'opponent-disconnected',
      graceEndsAt: T0 + 60_000,
    })
    t.advance(30_000)
    const back = t.connect('join')
    const sent = t.send(back, {
      type: 'reconnect',
      protocolVersion: PROTOCOL_VERSION,
      roomCode: t.code,
      sessionToken: token,
    })
    expect(sent[0]).toMatchObject({
      type: 'state-sync',
      seat: 'guest',
      phase: 'battle',
      lastAckSeq: 3,
    })
    expect(t.last(host, 'opponent-reconnected')).toBeDefined()
    t.drop(back)
    t.advance(59_999)
    expect(t.engine.phase).toBe('battle')
    t.advance(1)
    expect(t.last(host, 'game-over')).toMatchObject({
      winner: 'host',
      reason: 'forfeit-disconnect',
    })
  })

  it('rejects a reconnect with a wrong token, and a new socket replaces an old one', () => {
    const t = new Table()
    const { host } = startMatch(t)
    const bad = t.connect('join')
    t.send(bad, {
      type: 'reconnect',
      protocolVersion: PROTOCOL_VERSION,
      roomCode: t.code,
      sessionToken: 'x'.repeat(64),
    })
    expect(t.errors(bad)).toEqual(['INVALID_SESSION_TOKEN'])
    expect(t.closes.get(bad)).toBe(CLOSE.badToken)
    const token = t.engine.snapshot().seats.host!.token
    const second = t.connect('join')
    t.send(second, {
      type: 'reconnect',
      protocolVersion: PROTOCOL_VERSION,
      roomCode: t.code,
      sessionToken: token,
    })
    expect(t.closes.get(host)).toBe(CLOSE.replaced)
    expect(t.last(second, 'state-sync')).toBeDefined()
  })

  it('leaving mid-battle hands the opponent the win', () => {
    const t = new Table()
    const { host, guest } = startMatch(t)
    t.send(guest, { type: 'leave', seq: 4 })
    expect(t.closes.get(guest)).toBe(CLOSE.normal)
    expect(t.last(host, 'game-over')).toMatchObject({ winner: 'host', reason: 'opponent-left' })
  })

  it('leaving or dropping before the battle closes the room for the other player', () => {
    const a = lobby()
    a.t.send(a.guest, { type: 'leave', seq: 1 })
    expect(a.t.last(a.host, 'room-closed')).toEqual({
      type: 'room-closed',
      reason: 'opponent-left',
    })
    expect(a.t.destroyed).toBe(true)

    const b = lobby()
    b.t.drop(b.host)
    b.t.advance(60_000)
    expect(b.t.last(b.guest, 'room-closed')).toEqual({
      type: 'room-closed',
      reason: 'opponent-disconnected',
    })
    expect(b.t.destroyed).toBe(true)
  })
})

describe('room lifetime', () => {
  it('an unused room expires after 15 minutes of inactivity', () => {
    const t = new Table()
    const host = t.connect('create')
    t.send(host, create)
    t.advance(15 * 60 * 1000 - 1)
    expect(t.destroyed).toBe(false)
    t.advance(1)
    expect(t.last(host, 'room-closed')).toEqual({ type: 'room-closed', reason: 'expired' })
    expect(t.destroyed).toBe(true)
    expect(t.engine.nextAlarm()).toBeNull()
  })

  it('a finished room is cleaned up when both leave, or after its TTL', () => {
    const t = new Table()
    const { host, guest } = startMatch(t)
    t.send(guest, { type: 'leave', seq: 4 })
    expect(t.destroyed).toBe(false)
    t.drop(host)
    expect(t.destroyed).toBe(true)

    const u = new Table()
    const m = startMatch(u)
    u.send(m.guest, { type: 'leave', seq: 4 })
    u.advance(5 * 60 * 1000)
    expect(u.destroyed).toBe(true)
  })

  it('a rematch returns both players to placement with a new seed', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    const { host, guest } = startMatch(t)
    for (let i = 0; i < 3; i++) {
      t.advance(120_000)
      t.send(guest, { type: 'fire', seq: 4 + i, coord: freshTarget(t, 'guest') })
    }
    expect(t.engine.phase).toBe('finished')
    t.send(host, { type: 'rematch', seq: 4 })
    expect(t.last(guest, 'rematch-requested')).toEqual({ type: 'rematch-requested', by: 'host' })
    t.send(guest, { type: 'rematch', seq: 10 })
    expect(t.last(host, 'rematch-started')).toEqual({ type: 'rematch-started', phase: 'placement' })
    expect(t.engine.phase).toBe('placement')
    expect(t.engine.snapshot().seats.host!.fleet).toBeNull()
  })

  it('survives eviction: a reloaded room carries on from storage', () => {
    const t = new Table({ deps: { pickFirstTurn: () => 'host' } })
    const { host, guest } = startMatch(t)
    t.send(host, { type: 'fire', seq: 4, coord: freshTarget(t, 'host') })
    t.reload()
    t.send(guest, { type: 'fire', seq: 4, coord: freshTarget(t, 'guest') })
    expect(t.last(host, 'battle-events')).toMatchObject({ eventId: 2, actor: 'guest' })
    t.send(guest, { type: 'fire', seq: 4, coord: freshTarget(t, 'guest') })
    expect(t.errors(guest)).toEqual([])
  })
})

describe('connection limits', () => {
  it('caps message size, rejects bad JSON, unknown shapes and other protocol versions', () => {
    const t = new Table()
    const c = t.connect('create')
    t.send(c, 'x'.repeat(8 * 1024 + 1))
    t.send(c, '{not json')
    t.send(c, { type: 'fire', seq: 1, coord: { r: 10, c: 0 } })
    t.send(c, { type: 'create-room', protocolVersion: 2 })
    expect(t.errors(c)).toEqual([
      'MESSAGE_TOO_LARGE',
      'INVALID_MESSAGE',
      'INVALID_MESSAGE',
      'UNSUPPORTED_VERSION',
    ])
    expect(t.engine.reserved).toBe(true)
    expect(t.messages(c).some((m) => m.type === 'room-created')).toBe(false)
  })

  it('rate-limits each connection and closes a socket that keeps flooding', () => {
    const t = new Table({ config: { rateLimitMessages: 5, rateLimitWindowMs: 1000 } })
    const c = t.connect('create')
    t.send(c, create)
    for (let i = 0; i < 4; i++) t.send(c, { type: 'ping', ts: i })
    expect(t.errors(c)).toEqual([])
    t.send(c, { type: 'ping', ts: 99 })
    expect(t.errors(c)).toEqual(['RATE_LIMITED'])
    for (let i = 0; i < 10 && !t.closes.has(c); i++) t.send(c, { type: 'ping', ts: i })
    expect(t.closes.get(c)).toBe(CLOSE.rateLimited)

    const d = new Table({ config: { rateLimitMessages: 5, rateLimitWindowMs: 1000 } })
    const e = d.connect('create')
    for (let i = 0; i < 5; i++) d.send(e, { type: 'ping', ts: i })
    d.advance(1000)
    d.send(e, { type: 'ping', ts: 6 })
    expect(d.errors(e)).toEqual([])
  })

  it('answers ping with the server clock', () => {
    const t = new Table()
    const c = t.connect('create')
    expect(t.send(c, { type: 'ping', ts: 7 })).toEqual([{ type: 'pong', ts: 7, serverTime: T0 }])
  })
})

describe('reliability edge cases (F28)', () => {
  it('handles two guests racing to join the same room: first wins, second gets ROOM_FULL', () => {
    const t = new Table()
    const host = t.connect('create')
    t.send(host, create)
    const g1 = t.connect('join')
    const g2 = t.connect('join')
    t.send(g1, join(t.code))
    t.send(g2, join(t.code))
    expect(t.last(g1, 'room-joined')).toBeDefined()
    expect(t.errors(g2)).toEqual(['ROOM_FULL'])
    expect(t.closes.get(g2)).toBe(CLOSE.full)
    expect(t.engine.phase).toBe('faction')
  })

  it('rejects a guest joining after the host leaves before anyone joins', () => {
    const t = new Table()
    const host = t.connect('create')
    t.send(host, create)
    t.send(host, { type: 'leave', seq: 1 })
    expect(t.destroyed).toBe(true)

    const lateGuest = t.connect('join')
    t.send(lateGuest, join(t.code))
    expect(t.errors(lateGuest)).toEqual(['ROOM_NOT_FOUND'])
    expect(t.closes.get(lateGuest)).toBe(CLOSE.notFound)
  })

  it('closes the room when a player leaves during placement', () => {
    const t = new Table()
    const host = t.connect('create')
    const guest = t.connect('join')
    t.send(host, create)
    t.send(guest, join(t.code))
    t.send(host, { type: 'select-faction', seq: 1, faction: 'fremen' })
    t.send(guest, { type: 'select-faction', seq: 1, faction: 'harkonnen' })
    expect(t.engine.phase).toBe('placement')

    t.send(host, { type: 'leave', seq: 2 })
    expect(t.last(guest, 'room-closed')).toEqual({ type: 'room-closed', reason: 'opponent-left' })
    expect(t.destroyed).toBe(true)
  })

  it('rejects joining a code after the match has finished and closed', () => {
    const t = new Table()
    const { host, guest } = startMatch(t)
    t.send(guest, { type: 'leave', seq: 4 })
    t.drop(host)
    expect(t.destroyed).toBe(true)

    const newcomer = t.connect('join')
    t.send(newcomer, join(t.code))
    expect(t.errors(newcomer)).toEqual(['ROOM_NOT_FOUND'])
    expect(t.closes.get(newcomer)).toBe(CLOSE.notFound)
  })

  it('treats duplicate ready messages as idempotent without error', () => {
    const t = new Table()
    const host = t.connect('create')
    const guest = t.connect('join')
    t.send(host, create)
    t.send(guest, join(t.code))
    t.send(host, { type: 'select-faction', seq: 1, faction: 'fremen' })
    t.send(guest, { type: 'select-faction', seq: 1, faction: 'harkonnen' })
    const start = t.last(host, 'placement-start')!
    const hostFleet = fleetFor(createRng(1), start.rocks)
    t.send(host, { type: 'place-fleet', seq: 2, ships: hostFleet })
    t.send(host, { type: 'ready', seq: 3, ready: true })
    t.send(host, { type: 'ready', seq: 4, ready: true })
    expect(t.errors(host)).toEqual([])
    expect(t.messages(host).filter((m) => m.type === 'player-ready')).toHaveLength(1)
  })
})
