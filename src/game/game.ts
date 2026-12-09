import { allSunk, emptyBoard, fire, isRock, isStruck, isSunk, randomFleet } from './board'
import { FLEET } from './fleet'
import { DEFAULT_FACTION, matchFactions } from './faction'
import type { FactionId } from './faction'
import type { MatchEvent, MatchRecord } from './match'
import type { NormalWeaponId, PowerCharges, PowerId, PowerTarget, PowerUsages } from './powers'
import {
  addCharge,
  chargeEarned,
  FACTION_POWER,
  FACTION_WEAPON,
  powerArea,
  validPowerTarget,
  thumperBlock,
} from './powers'
import { fleetClearOfRocks, rocksForSeed } from './rocks'
import { createRng } from './rng'
import type { Board, Coord, InvalidReason, PlacedShip, ShotResult, Side } from './types'
import type { MoveCounts } from './worm'
import { applyWorm, lineBlocked, opponent, pickWormLine, strikeEarned, warningDue } from './worm'

export type Phase = 'player-turn' | 'ai-turn' | 'over'
export type Winner = Side | 'draw'

export type GameEvent =
  | {
      type: 'shot'
      by: Side
      coord: Coord
      result: ShotResult
      ship?: PlacedShip
      /** The shooter's normal weapon. Older events without it read as the default faction's. */
      weapon?: NormalWeaponId
    }
  /**
   * Team `by`'s special. `shots` are the new cells it fired on the board it attacks (rocks and
   * already-struck cells are skipped); it never touches the attacker's own board. `landed` is
   * false when the worm strike earned by the same move ended the match first.
   */
  | {
      type: 'power'
      by: Side
      power: PowerId
      target: PowerTarget
      area: Coord[]
      shots: { coord: Coord; result: ShotResult; ship?: PlacedShip }[]
      sunk: { side: Side; ship: PlacedShip }[]
      landed: boolean
    }
  /** Team `by` has one move left before its worm strikes `line` on the `target` board. */
  | { type: 'worm-warning'; by: Side; target: Side; line: Coord[] }
  /**
   * The strike team `by` earned on the `target` board. `warned` is set only when a ship sank on the
   * warned line after the sign was called, so the worm turned to `line` instead.
   */
  | {
      type: 'worm-strike'
      by: Side
      target: Side
      line: Coord[]
      hits: { side: Side; coord: Coord; ship: PlacedShip }[]
      /** Empty sand on the `target` board the worm marked as a miss, in sweep order. */
      marks: Coord[]
      sunk: { side: Side; ship: PlacedShip }[]
      warned?: Coord[]
    }
  /**
   * The strike team `by` earned found no line clear of rocks and wrecks, so it did not happen.
   * `warned` is the sign it cancels (a ship sank on it after the call), or null if none was called.
   */
  | { type: 'worm-skip'; by: Side; target: Side; warned: Coord[] | null }
  | { type: 'game-over'; winner: Winner }

export type GameState = {
  readonly phase: Phase
  /** 1-based. A round is one player move followed by one AI move. */
  readonly round: number
  /** The human's fleet (the AI fires here). */
  readonly player: Board
  /** The AI's fleet (the human fires here). */
  readonly ai: Board
  readonly rngState: number
  /** Moves each team has made. Every 5th one calls a worm strike on the other team's board. */
  readonly moves: MoveCounts
  /** Worm sign on each board: the line the next strike on that board will hit, or null. */
  readonly wormSign: Readonly<Record<Side, readonly Coord[] | null>>
  /** Every use of each team's special. */
  readonly powers: PowerUsages
  /** Special charges each team has stored: one per POWER_RECHARGE_MOVES moves, capped. */
  readonly charges: PowerCharges
  readonly winner: Winner | null
  readonly events: readonly GameEvent[]
  /** Replay data: seed, rocks, fleets and the ordered shot/worm log. */
  readonly match: MatchRecord
}

export type NewGameOptions = {
  /** Overrides the rocks derived from the seed (tests and replays). */
  readonly rocks?: readonly Coord[]
  /** The player's faction. The bot always gets the other one. */
  readonly playerFaction?: FactionId
}

export type StepResult =
  { ok: true; state: GameState; events: GameEvent[] } | { ok: false; reason: InvalidReason }

/**
 * One move by a team: a shot today, a special attack later. Every move counts toward the worm.
 * `check` runs before anything resolves. `resolve` applies the move to the state and appends its
 * events. `order` says how the move resolves against the worm strike it earns:
 * - 'before-worm': the move lands first, then the strike (shots: the target was chosen on the
 *   board as it stood, so the worm must not take the cell first).
 * - 'after-worm': the strike lands first, then the move resolves on the struck board (special
 *   attacks). If the strike ends the match, the move does not resolve.
 */
export type Move = {
  readonly check: (state: GameState, by: Side) => InvalidReason | null
  readonly resolve: (state: GameState, by: Side, events: GameEvent[]) => GameState
  readonly order: 'before-worm' | 'after-worm'
  /**
   * 'after-worm' moves only: records the move when the strike ended the match before it could
   * resolve, so the record still shows what was played.
   */
  readonly skip?: (state: GameState, by: Side, events: GameEvent[]) => GameState
}

/** Starts a match. Rocks come from the seed, and both boards get the same layout. */
export function newGame(
  playerShips: readonly PlacedShip[],
  seed: number,
  options: NewGameOptions = {},
): GameState {
  const rocks = [...(options.rocks ?? rocksForSeed(seed))]
  if (!fleetClearOfRocks(playerShips, rocks)) throw new Error('A ship is placed on a boulder')
  const rng = createRng(seed)
  const ai: Board = { ...emptyBoard(rocks), ships: randomFleet(rng, FLEET, rocks) }
  const player: Board = { ...emptyBoard(rocks), ships: [...playerShips] }
  return {
    phase: 'player-turn',
    round: 1,
    player,
    ai,
    rngState: rng.state,
    moves: { player: 0, ai: 0 },
    wormSign: { player: null, ai: null },
    powers: { player: [], ai: [] },
    charges: { player: 0, ai: 0 },
    winner: null,
    events: [],
    match: {
      version: 1,
      seed,
      factions: matchFactions(options.playerFaction ?? DEFAULT_FACTION),
      rocks,
      fleets: { player: [...playerShips], ai: [...ai.ships] },
      events: [],
    },
  }
}

function toMatchEvent(event: GameEvent, round: number, state: GameState): MatchEvent | null {
  switch (event.type) {
    case 'shot':
      return { type: 'shot', round, by: event.by, coord: event.coord, result: event.result }
    case 'power':
      return {
        type: 'power',
        round,
        by: event.by,
        power: event.power,
        target: event.target,
        move: state.powers[event.by].at(-1)?.move ?? state.moves[event.by],
        shots: event.shots.map(({ coord, result }) => ({ coord, result })),
        landed: event.landed,
      }
    case 'worm-warning':
      return { type: 'worm-warning', round, by: event.by, target: event.target, line: event.line }
    case 'worm-strike':
      return {
        type: 'worm-strike',
        round,
        by: event.by,
        target: event.target,
        line: event.line,
        hits: event.hits.map(({ side, coord }) => ({ side, coord })),
        marks: event.marks,
        ...(event.warned ? { warned: event.warned } : {}),
      }
    case 'worm-skip':
      return { type: 'worm-skip', round, by: event.by, target: event.target, warned: event.warned }
    case 'game-over':
      return null
  }
}

function winnerOf(state: GameState): Winner | null {
  const playerLost = allSunk(state.player)
  const aiLost = allSunk(state.ai)
  if (playerLost && aiLost) return 'draw'
  if (aiLost) return 'player'
  if (playerLost) return 'ai'
  return null
}

function finishIfOver(state: GameState, events: GameEvent[]): GameState {
  const winner = winnerOf(state)
  if (!winner) return state
  const ev: GameEvent = { type: 'game-over', winner }
  events.push(ev)
  return { ...state, phase: 'over', winner }
}

const boardOf = (state: GameState, side: Side): Board =>
  side === 'player' ? state.player : state.ai
const withBoard = (state: GameState, side: Side, board: Board): GameState =>
  side === 'player' ? { ...state, player: board } : { ...state, ai: board }

/** Counts one move for `side`. Every move type calls this exactly once. */
export function recordMove(state: GameState, side: Side): GameState {
  return { ...state, moves: { ...state.moves, [side]: state.moves[side] + 1 } }
}

/** True if `side`'s last counted move earned a worm strike that has not landed yet. */
export function wormStrikeDue(state: GameState, side: Side): boolean {
  return strikeEarned(state.moves[side]) && state.wormSign[opponent(side)] !== null
}

/**
 * Lands the strike `side` has earned on the board it attacks, then runs the win check (the worm
 * can sink the last ship). The worm never crosses a rock or a wreck: if a ship sank on the warned
 * line after the sign was called, it turns to another legal line from the seeded RNG. It damages
 * the line's ship cells and marks its untouched empty sand as misses. With no legal line (or
 * no sign, because none was legal when it was due) the strike is skipped. The sign is cleared
 * either way, so the team's next strike comes WORM_INTERVAL moves later. Does nothing if no strike
 * is due.
 */
export function resolveWormStrike(state: GameState, side: Side, events: GameEvent[]): GameState {
  if (!strikeEarned(state.moves[side])) return state
  const target = opponent(side)
  const warned = state.wormSign[target]
  const board = boardOf(state, target)
  const cleared = { ...state, wormSign: { ...state.wormSign, [target]: null } }
  if (warned && !lineBlocked(board, warned)) {
    return landWormStrike(cleared, side, [...warned], null, events)
  }
  const rng = createRng(state.rngState)
  const line = warned ? pickWormLine(rng, board) : null
  if (!line) {
    events.push({ type: 'worm-skip', by: side, target, warned: warned ? [...warned] : null })
    return cleared
  }
  return landWormStrike({ ...cleared, rngState: rng.state }, side, line, [...warned!], events)
}

function landWormStrike(
  state: GameState,
  side: Side,
  line: Coord[],
  warned: Coord[] | null,
  events: GameEvent[],
): GameState {
  const target = opponent(side)
  const res = applyWorm(boardOf(state, target), line)
  events.push({
    type: 'worm-strike',
    by: side,
    target,
    line,
    hits: res.hits.map((h) => ({ side: target, ...h })),
    marks: res.marks,
    sunk: res.sunk.map((ship) => ({ side: target, ship })),
    ...(warned ? { warned } : {}),
  })
  return finishIfOver(withBoard(state, target, res.board), events)
}

/**
 * Calls worm sign on the opposing board when `side`'s next move will earn a strike. The line
 * crosses no rock and no wreck; if every line does, no sign is called and the strike will be
 * skipped.
 */
export function callWormSign(state: GameState, side: Side, events: GameEvent[]): GameState {
  if (!warningDue(state.moves[side])) return state
  const target = opponent(side)
  const rng = createRng(state.rngState)
  const line = pickWormLine(rng, boardOf(state, target))
  if (!line) return state
  events.push({ type: 'worm-warning', by: side, target, line })
  return { ...state, rngState: rng.state, wormSign: { ...state.wormSign, [target]: line } }
}

function passTurn(state: GameState, by: Side): GameState {
  return by === 'player'
    ? { ...state, phase: 'ai-turn' }
    : { ...state, phase: 'player-turn', round: state.round + 1 }
}

/**
 * Plays one move: count it, land it and the worm strike it may earn in the move's order, run the
 * win check after each, call worm sign if the next move earns a strike, then pass the turn.
 */
export function playMove(state: GameState, by: Side, move: Move): StepResult {
  if (state.phase === 'over') return { ok: false, reason: 'game-over' }
  if (state.phase !== (by === 'player' ? 'player-turn' : 'ai-turn')) {
    return { ok: false, reason: 'not-your-turn' }
  }
  const invalid = move.check(state, by)
  if (invalid) return { ok: false, reason: invalid }

  const events: GameEvent[] = []
  let next = recordMove(state, by)
  if (move.order === 'after-worm') next = resolveWormStrike(next, by, events)
  if (next.phase !== 'over') {
    next = finishIfOver(move.resolve(next, by, events), events)
  } else if (move.skip) {
    // Log the skipped move before the game-over event the strike pushed.
    const over = events.pop()
    next = move.skip(next, by, events)
    if (over) events.push(over)
  }
  if (next.phase !== 'over' && move.order === 'before-worm') {
    next = resolveWormStrike(next, by, events)
  }
  if (next.phase !== 'over') next = passTurn(callWormSign(next, by, events), by)
  const logged = events.flatMap((e) => toMatchEvent(e, state.round, next) ?? [])
  const match = { ...next.match, events: [...next.match.events, ...logged] }
  return { ok: true, state: { ...next, events: [...state.events, ...events], match }, events }
}

/** A single shot at `coord` on the board the shooter attacks. */
export function shotMove(coord: Coord): Move {
  return {
    order: 'before-worm',
    check: (state, by) => {
      const outcome = fire(boardOf(state, opponent(by)), coord)
      return outcome.ok ? null : outcome.reason
    },
    resolve: (state, by, events) => {
      const target = opponent(by)
      const outcome = fire(boardOf(state, target), coord)
      if (!outcome.ok) throw new Error(`shot became illegal: ${outcome.reason}`)
      const weapon = FACTION_WEAPON[state.match.factions[by]]
      events.push({ type: 'shot', by, coord, result: outcome.result, ship: outcome.ship, weapon })
      return earnCharge(withBoard(state, target, outcome.board), by)
    },
  }
}

export const playerFire = (state: GameState, coord: Coord): StepResult =>
  playMove(state, 'player', shotMove(coord))

export const aiFire = (state: GameState, coord: Coord): StepResult =>
  playMove(state, 'ai', shotMove(coord))

/** The special attack `side`'s faction fields. */
export const powerOf = (state: GameState, side: Side): PowerId =>
  FACTION_POWER[state.match.factions[side]]

/**
 * Adds the charge `side`'s latest move earned, if it was a POWER_RECHARGE_MOVES-th move (capped at
 * POWER_MAX_CHARGES). Only shots call this: the move that spends a charge never earns one.
 */
export function earnCharge(state: GameState, side: Side): GameState {
  if (!chargeEarned(state.moves[side])) return state
  return { ...state, charges: { ...state.charges, [side]: addCharge(state.charges[side]) } }
}

/** Why `side` cannot use its special now, or null if it can (turn order and aim aside). */
export function powerBlocked(state: GameState, side: Side): InvalidReason | null {
  return state.charges[side] > 0 ? null : 'power-locked'
}

/**
 * A team's special attack, aimed at `target` on the board it attacks. It spends one charge, counts
 * as a move and resolves after any worm strike the same move earns. Rocks and cells already fired
 * on are skipped; every other cell in the area is fired on like a shot. It only ever damages the
 * enemy fleet. A Thumper may not be aimed so its area touches a rock or a sunken wreck (see
 * thumperBlock).
 */
export function powerMove(target: PowerTarget): Move {
  const used = (state: GameState, by: Side, hits: number): GameState => ({
    ...state,
    charges: { ...state.charges, [by]: state.charges[by] - 1 },
    powers: {
      ...state.powers,
      [by]: [
        ...state.powers[by],
        { power: powerOf(state, by), move: state.moves[by], round: state.round, target, hits },
      ],
    },
  })
  return {
    order: 'after-worm',
    check: (state, by) => {
      const power = powerOf(state, by)
      if (!validPowerTarget(power, target)) return 'out-of-bounds'
      const blocked = powerBlocked(state, by)
      if (blocked) return blocked
      const block = thumperBlock(power, boardOf(state, opponent(by)), target)
      return block === null ? null : block === 'rock' ? 'rock-blocked' : 'wreck-blocked'
    },
    resolve: (state, by, events) => {
      const power = powerOf(state, by)
      const area = powerArea(power, target)
      const enemySide = opponent(by)
      const before = boardOf(state, enemySide)
      let enemy = before
      const shots: Extract<GameEvent, { type: 'power' }>['shots'] = []
      for (const cell of area) {
        if (isRock(enemy.rocks, cell) || isStruck(enemy, cell)) continue
        const outcome = fire(enemy, cell)
        if (!outcome.ok) continue
        enemy = outcome.board
        shots.push({ coord: cell, result: outcome.result, ship: outcome.ship })
      }
      const sunk = before.ships
        .filter((s) => !isSunk(before, s) && isSunk(enemy, s))
        .map((ship) => ({ side: enemySide, ship }))
      const hits = shots.filter((s) => s.result === 'hit' || s.result === 'sunk').length
      events.push({ type: 'power', by, power, target, area, shots, sunk, landed: true })
      return used(withBoard(state, enemySide, enemy), by, hits)
    },
    skip: (state, by, events) => {
      const power = powerOf(state, by)
      const area = powerArea(power, target)
      events.push({ type: 'power', by, power, target, area, shots: [], sunk: [], landed: false })
      return used(state, by, 0)
    },
  }
}

export const playerPower = (state: GameState, target: PowerTarget): StepResult =>
  playMove(state, 'player', powerMove(target))

export const aiPower = (state: GameState, target: PowerTarget): StepResult =>
  playMove(state, 'ai', powerMove(target))
