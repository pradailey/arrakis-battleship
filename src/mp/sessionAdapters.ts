import { BOARD_SIZE, cellsOf, describeEvent, isSunk, sameCoord, thumperArea } from '../game'
import type {
  Board,
  Coord,
  GameEvent,
  PlacedShip,
  PowerId,
  PowerTarget,
  Side,
  ThumperBlock,
} from '../game'
import { chargeEarned, FACTION_POWER, POWER_MAX_CHARGES } from '../game/powers'
import type { ShotQueueState, SpecialReadyNotice } from '../game/shotQueue'
import { isQueueBusy, turnLabel } from '../game/shotQueue'
import type {
  ConnectionStatus,
  OpponentBoardView,
  MatchSessionState,
  SessionBattleEvent,
  SessionMode,
  SessionPhase,
} from '../shared/session'

const DUMMY_SHIP: PlacedShip = {
  id: '',
  name: '',
  size: 1,
  origin: { r: 0, c: 0 },
  orientation: 'h',
}

/**
 * Converts `SessionBattleEvent`s into `GameEvent`s suitable for `enqueueEvents` in `shotQueue.ts`.
 * `turn-skipped` has no animation item and is omitted; `worm-strike` hits omit ship identity in
 * networked mode and `shotQueue.ts` only reads `hit.coord`.
 */
export function toQueueableEvents(events: readonly SessionBattleEvent[]): GameEvent[] {
  const out: GameEvent[] = []
  for (const ev of events) {
    if (ev.type === 'turn-skipped') continue
    if (ev.type === 'worm-strike') {
      out.push({
        type: 'worm-strike',
        by: ev.by,
        target: ev.target,
        line: [...ev.line],
        hits: ev.hits.map((h) => ({
          side: h.side,
          coord: h.coord,
          ship: h.ship ?? DUMMY_SHIP,
        })),
        marks: [...ev.marks],
        sunk: ev.sunk.map((s) => ({ side: s.side, ship: s.ship })),
        ...(ev.warned ? { warned: [...ev.warned] } : {}),
      })
    } else if (ev.type === 'power') {
      out.push({
        type: 'power',
        by: ev.by,
        power: ev.power,
        target: ev.target,
        area: [...ev.area],
        shots: ev.shots.map((s) => ({
          coord: s.coord,
          result: s.result,
          ...(s.ship ? { ship: s.ship } : {}),
        })),
        sunk: ev.sunk.map((s) => ({ side: s.side, ship: s.ship })),
        landed: ev.landed,
      })
    } else if (ev.type === 'worm-warning') {
      out.push({
        type: 'worm-warning',
        by: ev.by,
        target: ev.target,
        line: [...ev.line],
      })
    } else if (ev.type === 'worm-skip') {
      out.push({
        type: 'worm-skip',
        by: ev.by,
        target: ev.target,
        warned: ev.warned ? [...ev.warned] : null,
      })
    } else if (ev.type === 'shot') {
      out.push({
        type: 'shot',
        by: ev.by,
        coord: ev.coord,
        result: ev.result,
        ...(ev.ship ? { ship: ev.ship } : {}),
        ...(ev.weapon ? { weapon: ev.weapon } : {}),
      })
    } else if (ev.type === 'game-over') {
      out.push({
        type: 'game-over',
        winner: ev.winner,
      })
    }
  }
  return out
}

/** Formats any `SessionBattleEvent` into a battle-log line. */
export function describeSessionEvent(ev: SessionBattleEvent): string {
  if (ev.type === 'turn-skipped') {
    return ev.side === 'player'
      ? `Your turn timed out (${ev.consecutiveSkips} consecutive skip${ev.consecutiveSkips === 1 ? '' : 's'}).`
      : `Opponent's turn timed out (${ev.consecutiveSkips} consecutive skip${ev.consecutiveSkips === 1 ? '' : 's'}).`
  }
  const [queueable] = toQueueableEvents([ev])
  return queueable ? describeEvent(queueable) : ''
}

/** True when player input must be locked (not player's turn, disconnected/reconnecting, or queue busy). */
export function isSessionInputLocked(
  queue: ShotQueueState,
  phase: SessionPhase,
  connection: ConnectionStatus = 'connected',
): boolean {
  return phase !== 'player-turn' || connection !== 'connected' || isQueueBusy(queue)
}

/**
 * Counts how many queueable events at the tail of `events` have not finished animating yet,
 * mirroring `unplayedEvents` in `src/game/sunkReveal.ts` for `SessionBattleEvent[]`.
 */
export function unplayedSessionEvents(
  events: readonly SessionBattleEvent[],
  queue: ShotQueueState,
): readonly SessionBattleEvent[] {
  const { active } = queue
  const playing =
    active !== null &&
    active.kind !== 'special-ready' &&
    !(active.kind === 'shot' && active.phase === 'sinking') &&
    !(
      active.kind === 'worm-strike' &&
      (active.phase === 'sinking' || (active.phase === 'submerge' && !active.sinks))
    ) &&
    !(active.kind === 'power' && active.phase === 'sinking')
  const pendingEvents = queue.pending.filter((item) => item.kind !== 'special-ready').length
  const count = (playing ? 1 : 0) + pendingEvents
  if (count === 0) return []
  const queueable = events.filter((e) => e.type !== 'turn-skipped')
  return queueable.slice(-count)
}

export function loggedSessionEvents(
  events: readonly SessionBattleEvent[],
  queue: ShotQueueState,
): readonly SessionBattleEvent[] {
  const unplayedCount = unplayedSessionEvents(events, queue).length
  if (unplayedCount === 0) return events
  // Walk backwards skipping `unplayedCount` queueable events.
  let remaining = unplayedCount
  let cut = events.length
  for (let i = events.length - 1; i >= 0 && remaining > 0; i--) {
    const ev = events[i]
    if (ev && ev.type !== 'turn-skipped') {
      remaining--
      cut = i
    }
  }
  return events.slice(0, cut)
}

function eventDamagesShip(event: SessionBattleEvent, side: Side, ship: PlacedShip): boolean {
  const shipCells = cellsOf(ship)
  switch (event.type) {
    case 'shot':
      return event.by !== side && shipCells.some((cell) => sameCoord(cell, event.coord))
    case 'worm-strike':
      return event.hits.some(
        (hit) => hit.side === side && shipCells.some((cell) => sameCoord(cell, hit.coord)),
      )
    case 'power':
      return (
        event.by !== side &&
        event.shots.some((shot) => shipCells.some((cell) => sameCoord(cell, shot.coord)))
      )
    case 'worm-warning':
    case 'worm-skip':
    case 'turn-skipped':
    case 'game-over':
      return false
  }
}

/** Own ships that are sunk and whose final damaging animation has settled. */
export function revealedOwnSunkShips(
  board: Board,
  unplayed: readonly SessionBattleEvent[],
): readonly PlacedShip[] {
  return board.ships.filter(
    (ship) => isSunk(board, ship) && !unplayed.some((ev) => eventDamagesShip(ev, 'player', ship)),
  )
}

/** Opponent ships that are sunk (already revealed by session) and whose final animation has settled. */
export function revealedOpponentSunkShips(
  opponentBoard: OpponentBoardView,
  unplayed: readonly SessionBattleEvent[],
): readonly PlacedShip[] {
  return opponentBoard.sunkShips.filter(
    (ship) => !unplayed.some((ev) => eventDamagesShip(ev, 'ai', ship)),
  )
}

/**
 * Computes whether a Thumper Strike aimed at `target` is blocked by a rock or a revealed sunken
 * wreck on `opponentBoard` — without needing unsunk opponent ship positions.
 */
export function thumperBlockOnOpponent(
  power: PowerId,
  opponentBoard: OpponentBoardView,
  target: PowerTarget,
): ThumperBlock | null {
  if (power !== 'thumper') return null
  const rocks = new Set(opponentBoard.rocks.map(({ r, c }) => `${r},${c}`))
  const wrecks = new Set<string>()
  for (const ship of opponentBoard.sunkShips) {
    for (const { r, c } of cellsOf(ship)) wrecks.add(`${r},${c}`)
  }
  const touches = (keys: ReadonlySet<string>, center: Coord): boolean =>
    thumperArea(center).some(({ r, c }) => keys.has(`${r},${c}`))
  const onRock = touches(rocks, target.coord)
  if (!onRock && !touches(wrecks, target.coord)) return null
  const blocked = new Set([...rocks, ...wrecks])
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!touches(blocked, { r, c })) return onRock ? 'rock' : 'wreck'
    }
  }
  return null
}

/** Turn status label for both local AI and networked multiplayer sessions. */
export function sessionTurnLabel(
  queue: ShotQueueState,
  { canFire, over, mode }: { canFire: boolean; over: boolean; mode: SessionMode },
): string {
  const base = turnLabel(queue, { canFire, over })
  if (mode === 'network' && base === 'Enemy is aiming…') {
    return "Opponent's turn."
  }
  return base
}

/**
 * The local player's special-ready notice for a session update, or null. Mirrors
 * `specialReadyForMove` so local and networked matches show the F25 banner on the same moves.
 */
export function specialReadyForSession(
  before: MatchSessionState,
  after: MatchSessionState,
  events: readonly SessionBattleEvent[],
): SpecialReadyNotice | null {
  if (after.phase === 'over') return null
  if (!events.some((e) => (e.type === 'shot' || e.type === 'power') && e.by === 'player'))
    return null
  if (after.moves.player === before.moves.player) return null
  if (!chargeEarned(after.moves.player)) return null
  return {
    power: FACTION_POWER[after.factions.player],
    charges: after.charges.player,
    full: before.charges.player >= POWER_MAX_CHARGES,
  }
}
