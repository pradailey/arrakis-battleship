import { createRng } from '../../src/game/rng'
import type { Rng } from '../../src/game/rng'
import {
  MAX_CONSECUTIVE_SKIPS,
  PROTOCOL_VERSION,
  parseServerMessage,
} from '../../src/shared/protocol'
import type { GameOverPayload, ProtocolCoord, Seat, ServerMessage } from '../../src/shared/protocol'
import type { RoomDeps } from '../src/room'
import { Table, currentTurn, startMatch } from './harness'

export type SentMove =
  | { seat: Seat; type: 'fire'; coord: ProtocolCoord }
  | { seat: Seat; type: 'fire-power'; target: { coord: ProtocolCoord; orientation?: 'h' | 'v' } }

export type ChaosOptions = {
  /** Chance per turn of each misbehaviour (0 disables it). */
  outOfTurn?: number
  duplicate?: number
  repeatShot?: number
  timeout?: number
  reconnect?: number
  evict?: number
}

export type MatchResult = {
  over: GameOverPayload
  moves: SentMove[]
  steps: number
  table: Table
  host: string
  guest: string
}

const MAX_STEPS = 2000

/** Throws if the room is in a state the rules forbid. */
export function checkInvariants(t: Table): void {
  const s = t.engine.snapshot()
  if (s.phase === 'battle') {
    const g = s.game
    if (!g) throw new Error('battle without a game')
    if (g.phase === 'over') throw new Error('room in battle but the game is over')
    if (s.turnDeadline === null || s.turnDeadline <= t.now - 1)
      throw new Error('battle without a live turn clock')
    for (const side of ['player', 'ai'] as const) {
      if (g.charges[side] < 0 || g.charges[side] > 2)
        throw new Error(`charges out of range: ${g.charges[side]}`)
    }
    for (const seat of ['host', 'guest'] as const) {
      if (s.consecutiveSkips[seat] >= MAX_CONSECUTIVE_SKIPS)
        throw new Error('skip limit passed without a forfeit')
    }
  }
  if (s.phase === 'finished' && !s.gameOver) throw new Error('finished without a result')
  if (s.phase !== 'battle' && s.turnDeadline !== null) throw new Error('turn clock outside battle')
}

function checkMessages(msgs: readonly ServerMessage[]): void {
  for (const m of msgs) {
    if (m.type === 'error' && m.code === 'INTERNAL_ERROR')
      throw new Error('server sent INTERNAL_ERROR')
    if (!parseServerMessage(m).success) throw new Error(`invalid outgoing ${m.type}`)
  }
}

/** Cells `seat` may still fire at, from the public view of the opponent board. */
function openCells(t: Table, seat: Seat): ProtocolCoord[] {
  const sync = t.engine.stateSync(seat)
  if (sync.type !== 'state-sync' || !sync.opponentBoard) return []
  const out: ProtocolCoord[] = []
  sync.opponentBoard.struck.forEach((row, r) => row.forEach((hit, c) => !hit && out.push({ r, c })))
  return out
}

function struckCell(t: Table, seat: Seat): ProtocolCoord | null {
  const sync = t.engine.stateSync(seat)
  if (sync.type !== 'state-sync' || !sync.opponentBoard) return null
  for (let r = 0; r < 10; r++)
    for (let c = 0; c < 10; c++) if (sync.opponentBoard.struck[r]![c]) return { r, c }
  return null
}

const pick = <T>(rng: Rng, list: readonly T[]): T => list[rng.int(list.length)]!

/**
 * Two scripted clients play a whole match through the room engine: random legal shots, the
 * special whenever a charge is stored (falling back to a shot if the target is refused), and
 * optional misbehaviour. Throws on any illegal state, bad message or hang.
 */
export function playScriptedMatch(
  seed: number,
  opts: { deps?: RoomDeps; chaos?: ChaosOptions; useSpecials?: boolean } = {},
): MatchResult {
  const rng = createRng(seed)
  const chaos = opts.chaos ?? {}
  const t = new Table({ deps: opts.deps ?? { pickSeed: () => seed >>> 0 } })
  const conns = startMatch(t, {
    fleetSeed: seed ^ 0x9e3779b9,
    hostFaction: rng.int(2) ? 'fremen' : 'harkonnen',
  })
  const conn: Record<Seat, string> = { host: conns.host, guest: conns.guest }
  const seq = { ...conns.seq }
  const tokens = {
    host: t.engine.snapshot().seats.host!.token,
    guest: t.engine.snapshot().seats.guest!.token,
  }
  const moves: SentMove[] = []
  const chance = (p?: number) => p !== undefined && p > 0 && rng.next() < p
  let steps = 0
  let lastSeen = { host: 0, guest: 0 }

  const send = (seat: Seat, msg: object) => {
    const before = t.messages(conn[seat]).length
    t.send(conn[seat], msg)
    return t.messages(conn[seat]).slice(before)
  }

  while (t.engine.phase === 'battle') {
    if (++steps > MAX_STEPS) throw new Error(`match ${seed} hung after ${MAX_STEPS} steps`)
    // Think time between turns, well inside the turn clock (and the per-socket rate limit).
    t.advance(500 + rng.int(1500))
    if (t.engine.phase !== 'battle') break
    const seat = currentTurn(t, conn.host)
    if (!seat) throw new Error('battle with no player to move')
    const other: Seat = seat === 'host' ? 'guest' : 'host'

    if (chance(chaos.outOfTurn)) {
      const got = send(other, {
        type: 'fire',
        seq: ++seq[other],
        coord: pick(rng, openCells(t, other)),
      })
      if (!got.some((m) => m.type === 'error' && m.code === 'NOT_YOUR_TURN'))
        throw new Error('out-of-turn shot accepted')
    }
    if (chance(chaos.repeatShot)) {
      const cell = struckCell(t, seat)
      if (cell) {
        const got = send(seat, { type: 'fire', seq: ++seq[seat], coord: cell })
        if (!got.some((m) => m.type === 'error' && m.code === 'ALREADY_STRUCK'))
          throw new Error('repeat shot accepted')
      }
    }
    if (chance(chaos.timeout)) {
      t.advance(t.config.turnTimeoutMs)
      checkInvariants(t)
      continue
    }
    if (chance(chaos.reconnect)) {
      const who: Seat = rng.int(2) ? seat : other
      t.drop(conn[who])
      t.advance(rng.int(t.config.reconnectGraceMs - 1))
      if (t.engine.phase !== 'battle') break
      const fresh = t.connect('join')
      t.send(fresh, {
        type: 'reconnect',
        protocolVersion: PROTOCOL_VERSION,
        roomCode: t.code,
        sessionToken: tokens[who],
      })
      if (!t.last(fresh, 'state-sync')) throw new Error('reconnect refused')
      conn[who] = fresh
      checkInvariants(t)
      if (t.engine.phase !== 'battle') break
      continue
    }
    if (chance(chaos.evict)) t.reload()

    const open = openCells(t, seat)
    if (open.length === 0) throw new Error('no open cells but the match goes on')
    const charges = t.engine.snapshot().game!.charges[seat === 'host' ? 'player' : 'ai']
    let msg: object
    let move: SentMove
    if ((opts.useSpecials ?? true) && charges > 0) {
      const target = {
        coord: pick(rng, open),
        orientation: rng.int(2) ? ('h' as const) : ('v' as const),
      }
      msg = { type: 'fire-power', seq: ++seq[seat], target }
      move = { seat, type: 'fire-power', target }
    } else {
      const coord = pick(rng, open)
      msg = { type: 'fire', seq: ++seq[seat], coord }
      move = { seat, type: 'fire', coord }
    }
    let got = send(seat, msg)
    const refused = got.find((m) => m.type === 'error')
    if (refused && move.type === 'fire-power') {
      if (refused.type !== 'error' || !['WRECK_BLOCKED', 'ROCK_BLOCKED'].includes(refused.code)) {
        throw new Error(
          `special refused with ${refused.type === 'error' ? refused.code : refused.type}`,
        )
      }
      const coord = pick(rng, open)
      move = { seat, type: 'fire', coord }
      got = send(seat, { type: 'fire', seq: ++seq[seat], coord })
    }
    const err = got.find((m) => m.type === 'error')
    if (err) throw new Error(`legal move refused: ${JSON.stringify(err)}`)
    moves.push(move)
    if (chance(chaos.duplicate)) {
      const n = t.messages(conn[seat]).length
      t.send(conn[seat], { ...move, seq: seq[seat], seat: undefined })
      if (t.messages(conn[seat]).length !== n) throw new Error('duplicate action was not ignored')
    }
    checkInvariants(t)
    for (const s of ['host', 'guest'] as const) {
      checkMessages(t.messages(conn[s]).slice(lastSeen[s]))
    }
    lastSeen = { host: t.messages(conn.host).length, guest: t.messages(conn.guest).length }
  }

  checkInvariants(t)
  const over = t.last(conn.host, 'game-over') ?? t.last(conn.guest, 'game-over')
  if (!over) throw new Error(`match ${seed} left battle without a game-over`)
  for (const s of ['host', 'guest'] as const) checkMessages(t.messages(conn[s]))
  return { over, moves, steps, table: t, host: conn.host, guest: conn.guest }
}
