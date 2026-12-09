import { randomFleet } from '../../src/game/board'
import { isSunk } from '../../src/game/board'
import { FLEET } from '../../src/game/fleet'
import { createRng } from '../../src/game/rng'
import type { Rng } from '../../src/game/rng'
import type { Coord } from '../../src/game/types'
import { PROTOCOL_VERSION } from '../../src/shared/protocol'
import type {
  ProtocolPlacedShip,
  PublicBattleState,
  Seat,
  ServerMessage,
} from '../../src/shared/protocol'
import { DEFAULT_CONFIG } from '../src/config'
import type { ServerConfig } from '../src/config'
import { RoomEngine } from '../src/room'
import type { ConnIntent, Effect, RoomDeps, RoomSnapshot } from '../src/room'
import { ships as wireShips } from '../src/wire'

export const T0 = 1_000_000

type ShipLike = { id: string; origin: { r: number; c: number }; orientation: string }

const isShipLike = (v: unknown): v is ShipLike =>
  typeof v === 'object' && v !== null && 'origin' in v && 'orientation' in v && 'id' in v

function shipsIn(value: unknown, found: ShipLike[] = []): ShipLike[] {
  if (Array.isArray(value)) for (const v of value) shipsIn(v, found)
  else if (typeof value === 'object' && value !== null) {
    if (isShipLike(value)) found.push(value)
    for (const v of Object.values(value)) shipsIn(v, found)
  }
  return found
}

const sameShip = (a: ShipLike, b: ShipLike) =>
  a.id === b.id &&
  a.origin.r === b.origin.r &&
  a.origin.c === b.origin.c &&
  a.orientation === b.orientation

/**
 * Drives a RoomEngine the way the Durable Object does, recording what each socket receives.
 * After every input it checks the hidden-information rule: before game-over no message to a
 * seat contains an opponent ship that is still afloat.
 */
export class Table {
  engine: RoomEngine
  now = T0
  readonly config: ServerConfig
  readonly code: string
  readonly inbox = new Map<string, ServerMessage[]>()
  readonly closes = new Map<string, number>()
  readonly seats = new Map<string, Seat>()
  destroyed = false
  private nextConn = 1

  constructor(opts: { config?: Partial<ServerConfig>; deps?: RoomDeps; code?: string } = {}) {
    this.config = { ...DEFAULT_CONFIG, ...opts.config }
    this.code = opts.code ?? 'DUNE42'
    this.engine = new RoomEngine(this.config, null, opts.deps ?? {}, this.now)
    this.deps = opts.deps ?? {}
  }

  private readonly deps: RoomDeps

  /** Opens a socket. A create socket reserves the room, as the Durable Object's fetch does. */
  connect(intent: ConnIntent): string {
    if (intent === 'create' && !this.engine.reserve(this.code, this.now))
      throw new Error('code in use')
    const id = `c${this.nextConn++}`
    this.inbox.set(id, [])
    this.conns.set(id, intent)
    return id
  }

  private readonly conns = new Map<string, ConnIntent>()

  send(conn: string, msg: object | string): ServerMessage[] {
    const intent = this.conns.get(conn)
    if (!intent) throw new Error(`unknown conn ${conn}`)
    if (this.closes.has(conn)) throw new Error(`conn ${conn} is closed`)
    const raw = typeof msg === 'string' ? msg : JSON.stringify(msg)
    const before = this.inbox.get(conn)!.length
    this.apply(this.engine.receive({ id: conn, intent }, raw, this.now))
    return this.inbox.get(conn)!.slice(before)
  }

  drop(conn: string): void {
    this.closes.set(conn, 1006)
    this.apply(this.engine.disconnect(conn, this.now))
  }

  /** Moves the clock forward, firing the alarm whenever it is due. */
  advance(ms: number): void {
    const end = this.now + ms
    for (;;) {
      const next = this.engine.nextAlarm()
      if (next === null || next > end) break
      this.now = Math.max(this.now, next)
      this.apply(this.engine.tick(this.now))
    }
    this.now = end
  }

  /** Simulates eviction: a new engine loads the persisted snapshot (as JSON, like storage). */
  reload(): void {
    const snap = JSON.parse(JSON.stringify(this.engine.snapshot())) as RoomSnapshot
    this.engine = new RoomEngine(this.config, snap, this.deps, this.now)
  }

  messages(conn: string): ServerMessage[] {
    return this.inbox.get(conn) ?? []
  }

  last<K extends ServerMessage['type']>(
    conn: string,
    type: K,
  ): Extract<ServerMessage, { type: K }> | undefined {
    const list = this.messages(conn).filter((m) => m.type === type)
    return list[list.length - 1] as Extract<ServerMessage, { type: K }> | undefined
  }

  errors(conn: string): string[] {
    return this.messages(conn).flatMap((m) => (m.type === 'error' ? [m.code] : []))
  }

  private apply(effects: Effect[]): void {
    for (const e of effects) {
      if (e.kind === 'destroy') this.destroyed = true
      else if (e.kind === 'bind') this.seats.set(e.conn, e.seat)
      else if (e.kind === 'close') this.closes.set(e.conn, e.code)
      else {
        if (this.closes.has(e.conn)) throw new Error(`sent ${e.msg.type} to closed conn ${e.conn}`)
        this.checkHidden(e.conn, e.msg)
        this.inbox.get(e.conn)!.push(e.msg)
      }
    }
  }

  private checkHidden(conn: string, msg: ServerMessage): void {
    if (msg.type === 'game-over') return
    if (msg.type === 'state-sync' && msg.gameOver) return
    const seat = this.seats.get(conn)
    const found = shipsIn(msg)
    if (found.length === 0) return
    const snap = this.engine.snapshot()
    if (!seat) throw new Error(`${msg.type} with ships sent to an unseated conn`)
    const other: Seat = seat === 'host' ? 'guest' : 'host'
    const own = snap.seats[seat]?.fleet ?? []
    const board = snap.game ? (other === 'host' ? snap.game.player : snap.game.ai) : null
    for (const s of found) {
      if (own.some((o) => sameShip(o, s))) continue
      const theirs = board?.ships.find((o) => sameShip(o, s))
      if (board && theirs && isSunk(board, theirs)) continue
      throw new Error(`hidden-info leak: ${msg.type} to ${seat} reveals ${s.id} before it sank`)
    }
  }
}

export const fleetFor = (rng: Rng, rocks: readonly Coord[]): ProtocolPlacedShip[] =>
  wireShips(randomFleet(rng, FLEET, rocks))

/** Seats a host and a guest and walks the room through factions and placement into battle. */
export function startMatch(
  t: Table,
  opts: { fleetSeed?: number; hostFaction?: 'fremen' | 'harkonnen' } = {},
): { host: string; guest: string; seq: Record<Seat, number> } {
  const host = t.connect('create')
  t.send(host, { type: 'create-room', protocolVersion: PROTOCOL_VERSION })
  const guest = t.connect('join')
  t.send(guest, { type: 'join-room', protocolVersion: PROTOCOL_VERSION, roomCode: t.code })
  const hf = opts.hostFaction ?? 'fremen'
  const gf = hf === 'fremen' ? 'harkonnen' : 'fremen'
  t.send(host, { type: 'select-faction', seq: 1, faction: hf })
  t.send(guest, { type: 'select-faction', seq: 1, faction: gf })
  const start = t.last(host, 'placement-start')
  if (!start) throw new Error('placement did not start')
  const rng = createRng(opts.fleetSeed ?? start.seed ^ 0x5eed)
  t.send(host, { type: 'place-fleet', seq: 2, ships: fleetFor(rng, start.rocks) })
  t.send(guest, { type: 'place-fleet', seq: 2, ships: fleetFor(rng, start.rocks) })
  t.send(host, { type: 'ready', seq: 3, ready: true })
  t.send(guest, { type: 'ready', seq: 3, ready: true })
  if (!t.last(host, 'match-start')) throw new Error('battle did not start')
  return { host, guest, seq: { host: 3, guest: 3 } }
}

/** The latest authoritative battle state either seat has been told. */
export function battleState(t: Table, conn: string): PublicBattleState | null {
  const msgs = t.messages(conn)
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]!
    if (m.type === 'battle-events') return m.state
    if (m.type === 'state-sync') return m.battle
  }
  return null
}

export function currentTurn(t: Table, conn: string): Seat | null {
  const st = battleState(t, conn)
  if (st) return st.turn
  return t.last(conn, 'match-start')?.firstTurn ?? null
}
