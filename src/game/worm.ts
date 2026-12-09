import { cellsOf, emptyBoard, isSunk, isStruck, shipAt, strike } from './board'
import type { MatchEvent, MatchRecord } from './match'
import type { Rng } from './rng'
import type { Board, Coord, PlacedShip, Side } from './types'
import { BOARD_SIZE } from './types'

/** A team calls a worm strike with every WORM_INTERVAL-th move it makes (5th, 10th, 15th, ...). */
export const WORM_INTERVAL = 5
export const WORM_LENGTH = 3

/** The team whose moves `side` answers: a strike earned by one team lands on the other's board. */
export const opponent = (side: Side): Side => (side === 'player' ? 'ai' : 'player')

/** Per-team move counters. Shots and special attacks are both moves. */
export type MoveCounts = Readonly<Record<Side, number>>

/** True if the team that has made `moves` moves has just earned a worm strike. */
export const strikeEarned = (moves: number): boolean => moves > 0 && moves % WORM_INTERVAL === 0

/** True if the team's next move earns a strike, so worm sign must be called now. */
export const warningDue = (moves: number): boolean => (moves + 1) % WORM_INTERVAL === 0

/** Moves the team still has to make until its strike lands (1 while worm sign is showing). */
export const movesUntilStrike = (moves: number): number => WORM_INTERVAL - (moves % WORM_INTERVAL)

/** Every line the worm can take, in a fixed order: horizontal lines row by row, then vertical. */
export const WORM_LINES: readonly (readonly Coord[])[] = (['h', 'v'] as const).flatMap((dir) =>
  Array.from({ length: BOARD_SIZE * (BOARD_SIZE - WORM_LENGTH + 1) }, (_, k) => {
    const across = Math.floor(k / (BOARD_SIZE - WORM_LENGTH + 1))
    const along = k % (BOARD_SIZE - WORM_LENGTH + 1)
    return Array.from({ length: WORM_LENGTH }, (_, i) =>
      dir === 'h' ? { r: across, c: along + i } : { r: along + i, c: across },
    )
  }),
)

/** Board indexes (r * BOARD_SIZE + c) of every cell of a sunk ship on `board`. */
function wreckCells(board: Board): Set<number> {
  const cells = new Set<number>()
  for (const ship of board.ships) {
    if (isSunk(board, ship)) for (const { r, c } of cellsOf(ship)) cells.add(r * BOARD_SIZE + c)
  }
  return cells
}

const crosses = (wrecks: ReadonlySet<number>, line: readonly Coord[]) =>
  line.some(({ r, c }) => wrecks.has(r * BOARD_SIZE + c))

/** True if any cell of `line` belongs to a ship that is already sunk on `board`. */
export const overlapsWreck = (board: Board, line: readonly Coord[]): boolean =>
  crosses(wreckCells(board), line)

/** The lines the worm may strike on `board`: every line that does not cross a wreck. */
export function legalWormLines(board: Board): (readonly Coord[])[] {
  const wrecks = wreckCells(board)
  return wrecks.size === 0 ? [...WORM_LINES] : WORM_LINES.filter((line) => !crosses(wrecks, line))
}

/**
 * Picks the worm's line on `board` with the seeded RNG, among the lines that cross no wreck. Rocks
 * do not count: the worm passes over them. Returns null, without drawing, when no line is legal.
 */
export function pickWormLine(rng: Rng, board: Board): Coord[] | null {
  const legal = legalWormLines(board)
  if (legal.length === 0) return null
  return [...legal[rng.int(legal.length)]!]
}

/** 1-based row the log names for a line: its own row, or the middle row of a vertical line. */
export const wormRow = (line: readonly Coord[]): number =>
  (line[Math.floor(line.length / 2)]?.r ?? 0) + 1

export type WormResult = {
  board: Board
  /** Ship cells newly damaged by the worm. */
  hits: { coord: Coord; ship: PlacedShip }[]
  /** Ships that were afloat before and are sunk after. */
  sunk: PlacedShip[]
}

/** Damages every unstruck ship cell in the line. Empty sand and rocks are left untouched. */
export function applyWorm(board: Board, line: readonly Coord[]): WormResult {
  const hits: WormResult['hits'] = []
  for (const coord of line) {
    const ship = shipAt(board, coord)
    if (ship && !isStruck(board, coord)) hits.push({ coord, ship })
  }
  const next = strike(
    board,
    hits.map((h) => h.coord),
  )
  const sunk = board.ships.filter((s) => !isSunk(board, s) && isSunk(next, s))
  return { board: next, hits, sunk }
}

export const wormTouches = (ship: PlacedShip, line: readonly Coord[]): boolean =>
  cellsOf(ship).some((a) => line.some((b) => a.r === b.r && a.c === b.c))

/** Match-record events that count as a move for the worm counter. New move types belong here. */
export const isMoveEvent = (e: MatchEvent): e is Extract<MatchEvent, { type: 'shot' | 'power' }> =>
  e.type === 'shot' || e.type === 'power'

const sameLine = (a: readonly Coord[], b: readonly Coord[]) =>
  a.length === b.length && a.every((p, i) => p.r === b[i]?.r && p.c === b[i]?.c)

/** Each board as the record has left it so far: the fleet plus every cell fired on or struck. */
type RecordBoards = Record<Side, Board>

function applyRecordEvent(boards: RecordBoards, e: MatchEvent): void {
  const hit = (side: Side, coords: readonly Coord[]) => {
    boards[side] = strike(boards[side], coords)
  }
  if (e.type === 'shot') hit(opponent(e.by), [e.coord])
  else if (e.type === 'power') {
    hit(
      opponent(e.by),
      e.shots.map((s) => s.coord),
    )
    hit(
      e.by,
      e.friendly.map((f) => f.coord),
    )
  } else if (e.type === 'worm-strike') {
    for (const h of e.hits) hit(h.side, [h.coord])
  }
}

/**
 * Checks a finished match record against the per-team worm rules: worm sign right after a team's
 * 4th, 9th, ... move on the board it attacks, and the strike on that same line after its 5th,
 * 10th, ... move. No sign or strike line may cross a wreck. A strike turns from its warned line
 * only when a ship sank on that line in between, and is skipped only when no line is clear of
 * wrecks. Returns one message per violation (empty when the record is consistent).
 */
export function wormRecordErrors(record: MatchRecord): string[] {
  const errors: string[] = []
  const moves: Record<Side, number> = { player: 0, ai: 0 }
  const sign: Record<Side, readonly Coord[] | null> = { player: null, ai: null }
  const boards: RecordBoards = {
    player: { ...emptyBoard(record.rocks), ships: [...record.fleets.player] },
    ai: { ...emptyBoard(record.rocks), ships: [...record.fleets.ai] },
  }
  const noLegalLine = (side: Side) => legalWormLines(boards[side]).length === 0
  let lastMover: Side | null = null
  let expectSign: Side | null = null
  let expectStrike: Side | null = null
  /** A strike that landed ahead of the special attack that earned it (specials resolve after). */
  let earlyStrike: Side | null = null
  let index = -1
  const fail = (msg: string) => errors.push(`${msg} (event ${index})`)
  for (const e of record.events) {
    index++
    if (isMoveEvent(e)) {
      if (expectStrike) fail(`${expectStrike} earned a strike that never landed`)
      if (expectSign && !noLegalLine(opponent(expectSign))) {
        fail(`${expectSign} never called worm sign`)
      }
      lastMover = e.by
      moves[e.by]++
      const earned = strikeEarned(moves[e.by])
      if (e.type === 'power') {
        if (earned && earlyStrike !== e.by) fail(`${e.by}'s special did not follow its worm strike`)
        expectStrike = null
      } else {
        expectStrike = earned ? e.by : null
      }
      earlyStrike = null
      expectSign = warningDue(moves[e.by]) ? e.by : null
      applyRecordEvent(boards, e)
      continue
    }
    if (e.type === 'worm-warning') {
      if (expectSign !== lastMover || e.target !== opponent(e.by) || e.by !== lastMover) {
        fail(`unexpected worm sign by ${e.by} on ${e.target}`)
      }
      if (overlapsWreck(boards[e.target], e.line)) fail(`worm sign on ${e.target} crosses a wreck`)
      sign[e.target] = e.line
      expectSign = null
    } else if (e.type === 'worm-strike' || e.type === 'worm-skip') {
      const following = record.events[index + 1]
      const beforeSpecial =
        expectStrike === null &&
        following?.type === 'power' &&
        following.by === e.by &&
        strikeEarned(moves[e.by] + 1)
      if (beforeSpecial) earlyStrike = e.by
      const kind = e.type === 'worm-strike' ? 'strike' : 'skip'
      if ((!beforeSpecial && expectStrike !== e.by) || e.target !== opponent(e.by)) {
        fail(`unexpected worm ${kind} by ${e.by} on ${e.target}`)
      }
      const called = sign[e.target]
      const board = boards[e.target]
      const warned = e.type === 'worm-strike' ? (e.warned ?? e.line) : e.warned
      if (warned === null) {
        if (called) fail(`skip on ${e.target} ignored its worm sign`)
      } else if (!called || !sameLine(called, warned)) {
        fail(`${kind} on ${e.target} had no matching sign`)
      }
      const turned = e.type === 'worm-skip' ? e.warned !== null : e.warned !== undefined
      if (turned && warned && !overlapsWreck(board, warned)) {
        fail(`${kind} on ${e.target} left a sign that crosses no wreck`)
      }
      if (e.type === 'worm-strike') {
        if (overlapsWreck(board, e.line)) fail(`strike on ${e.target} crosses a wreck`)
        if (e.hits.some((h) => h.side !== e.target))
          fail(`strike on ${e.target} hit the other board`)
        applyRecordEvent(boards, e)
      } else if (!noLegalLine(e.target)) {
        fail(`skip on ${e.target} while a line was clear of wrecks`)
      }
      sign[e.target] = null
      expectStrike = null
    }
  }
  return errors
}
