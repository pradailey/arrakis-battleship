import { describe, expect, it } from 'vitest'
import { cellsOf, emptyBoard, fire, isStruck, isSunk, randomFleet, strike, viewOf } from './board'
import { FLEET } from './fleet'
import type { GameEvent, GameState } from './game'
import { aiFire, newGame, playerFire } from './game'
import { describeEvent } from './messages'
import { replayMatch, replayMatches } from './replay'
import { createRng } from './rng'
import { rocksForSeed } from './rocks'
import type { Board, Coord, PlacedShip, Side } from './types'
import {
  applyWorm,
  legalWormLines,
  movesUntilStrike,
  overlapsWreck,
  pickWormLine,
  WORM_INTERVAL,
  WORM_LINES,
  wormRecordErrors,
} from './worm'

const ship = (id: string, size: number, r: number, c: number, o: 'h' | 'v' = 'h'): PlacedShip => ({
  id,
  name: id,
  size,
  origin: { r, c },
  orientation: o,
})

const must = (res: ReturnType<typeof playerFire>): GameState => {
  if (!res.ok) throw new Error(`unexpected invalid move: ${res.reason}`)
  return res.state
}

const key = ({ r, c }: Coord) => `${r},${c}`

/** Independent of worm.ts: true if a cell of `line` lies on a ship whose every cell is struck. */
const crossesWreck = (board: Board, line: readonly Coord[]) =>
  board.ships.some(
    (s) =>
      cellsOf(s).every((cell) => board.struck[cell.r]?.[cell.c] === true) &&
      cellsOf(s).some((cell) => line.some((p) => key(p) === key(cell))),
  )

/**
 * Wrecks on columns C, F and I and rows 3, 6 and 9 (0-based 2, 5, 8): every 3-cell line on a
 * 10x10 board crosses one of them. The row ships stop at the column ships, so no cell is shared.
 */
const blockingShips = (): PlacedShip[] => [
  ...[2, 5, 8].map((c) => ship(`col${c}`, 10, 0, c, 'v')),
  ...[2, 5, 8].flatMap((r) => [
    ship(`row${r}a`, 2, r, 0),
    ship(`row${r}b`, 2, r, 3),
    ship(`row${r}c`, 2, r, 6),
    ship(`row${r}d`, 1, r, 9),
  ]),
]
const blockingCells = () => blockingShips().flatMap(cellsOf)

const withAiBoard = (s: GameState, ships: PlacedShip[], struck: Coord[]): GameState => ({
  ...s,
  ai: strike({ ...emptyBoard(s.ai.rocks), ships }, struck),
})

/** An unstruck cell with no ship on `side`'s board, scanning from `from`. */
function emptyCell(s: GameState, side: Side, from = 0): Coord {
  const board = side === 'ai' ? s.ai : s.player
  const ships = new Set(board.ships.flatMap(cellsOf).map(key))
  for (let i = 0; i < 100; i++) {
    const idx = (from + i) % 100
    const coord = { r: Math.floor(idx / 10), c: idx % 10 }
    const rock = board.rocks.some((k) => key(k) === key(coord))
    if (!rock && !ships.has(key(coord)) && !isStruck(board, coord)) return coord
  }
  throw new Error('no empty cell')
}

/** Both sides fire into empty cells for `rounds` rounds. */
function quietRounds(state: GameState, rounds: number): GameState {
  let s = state
  for (let i = 0; i < rounds && s.phase !== 'over'; i++) {
    s = must(playerFire(s, emptyCell(s, 'ai', s.round * 7)))
    if (s.phase === 'over') break
    s = must(aiFire(s, emptyCell(s, 'player', s.round * 7)))
  }
  return s
}

const onRock = (rocks: readonly Coord[], line: readonly Coord[]) =>
  line.some((p) => rocks.some((k) => key(k) === key(p)))

/** Rocks on rows 3, 6, 9 and columns C, F, I: every 3-cell line on the board touches one. */
const blockingRocks = (): Coord[] => {
  const rocks: Coord[] = []
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) if (r % 3 === 2 || c % 3 === 2) rocks.push({ r, c })
  }
  return rocks
}

const fleetFor = (seed: number, fleetSeed = 1) =>
  randomFleet(createRng(fleetSeed), FLEET, rocksForSeed(seed))

const ofType = <T extends GameEvent['type']>(events: readonly GameEvent[], type: T) =>
  events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type)

describe('worm line choice', () => {
  it('lists all 160 lines once, each 3 cells in a row or column on the board', () => {
    expect(WORM_LINES).toHaveLength(160)
    expect(new Set(WORM_LINES.map((l) => l.map(key).join(' '))).size).toBe(160)
    for (const line of WORM_LINES) {
      const [a, b, c] = line
      expect(a && b && c).toBeTruthy()
      const straight = (a!.r === c!.r && c!.c - a!.c === 2) || (a!.c === c!.c && c!.r - a!.r === 2)
      expect(straight).toBe(true)
      for (const p of line) expect(p.r >= 0 && p.r < 10 && p.c >= 0 && p.c < 10).toBe(true)
    }
  })

  it('never picks a line over a rock or a wreck, across 1,000 seeds with random wrecks', () => {
    for (let seed = 0; seed < 1000; seed++) {
      const rng = createRng(seed)
      const ships = randomFleet(rng, FLEET, rocksForSeed(seed))
      const sunk = ships.filter(() => rng.next() < 0.6)
      const partial = ships.filter((s) => !sunk.includes(s)).map((s) => cellsOf(s)[0]!)
      const board = strike({ ...emptyBoard(rocksForSeed(seed)), ships }, [
        ...sunk.flatMap(cellsOf),
        ...partial,
      ])
      const line = pickWormLine(createRng(seed), board)
      expect(line).not.toBeNull()
      expect(crossesWreck(board, line!)).toBe(false)
      expect(onRock(board.rocks, line!)).toBe(false)
      expect(pickWormLine(createRng(seed), board)).toEqual(line)
    }
  })

  it('never picks a line over a rock, but may pick one over a hit (but afloat) ship', () => {
    const rocks = [{ r: 0, c: 1 }]
    const board = strike({ ...emptyBoard(rocks), ships: [ship('a', 3, 1, 0)] }, [{ r: 1, c: 0 }])
    const legal = legalWormLines(board).map((l) => l.map(key).join(' '))
    expect(legal).not.toContain('0,0 0,1 0,2')
    expect(legal).not.toContain('0,1 0,2 0,3')
    expect(legal).not.toContain('0,1 1,1 2,1')
    expect(legal).toContain('1,0 1,1 1,2')
    // 160 lines minus the 3 through the rock.
    expect(legal).toHaveLength(157)
  })

  it('returns null without drawing when every line crosses a wreck', () => {
    const board = strike({ ...emptyBoard(), ships: blockingShips() }, blockingCells())
    expect(legalWormLines(board)).toEqual([])
    const rng = createRng(9)
    const before = rng.state
    expect(pickWormLine(rng, board)).toBeNull()
    expect(rng.state).toBe(before)
  })

  it('in 1,000 seeded matches no worm sign or strike line ever crosses a rock or a wreck', () => {
    let turned = 0
    let strikes = 0
    for (let seed = 0; seed < 1000; seed++) {
      let s = newGame(fleetFor(seed, seed + 1), seed)
      const aim = createRng(seed ^ 0x5eed)
      while (s.phase !== 'over') {
        const by: Side = s.phase === 'player-turn' ? 'player' : 'ai'
        const target: Side = by === 'player' ? 'ai' : 'player'
        const board = target === 'ai' ? s.ai : s.player
        const open = WORM_LINES.flat().filter((p) => !isStruck(board, p))
        const coord = open[aim.int(open.length)]!
        const res = by === 'player' ? playerFire(s, coord) : aiFire(s, coord)
        if (!res.ok) throw new Error(res.reason)
        const outcome = fire(board, coord)
        if (!outcome.ok) throw new Error(outcome.reason)
        for (const e of res.events) {
          if (e.type === 'worm-strike') {
            strikes++
            // A shot lands before the strike it earns, so the worm meets the board after the shot.
            expect(crossesWreck(outcome.board, e.line)).toBe(false)
            expect(onRock(s.match.rocks, e.line)).toBe(false)
            if (e.warned) {
              turned++
              expect(crossesWreck(outcome.board, e.warned)).toBe(true)
            }
          }
          if (e.type === 'worm-warning') {
            const after = e.target === 'ai' ? res.state.ai : res.state.player
            expect(crossesWreck(after, e.line)).toBe(false)
            expect(onRock(s.match.rocks, e.line)).toBe(false)
          }
        }
        s = res.state
      }
      expect(wormRecordErrors(s.match)).toEqual([])
    }
    expect(strikes).toBeGreaterThan(10_000)
    expect(turned).toBeGreaterThan(0)
  }, 60_000)
})

describe('the worm marks empty sand', () => {
  const line = [
    { r: 3, c: 2 },
    { r: 3, c: 3 },
    { r: 3, c: 4 },
    { r: 3, c: 5 },
  ]

  it('marks every unfired empty cell as a miss and damages every unfired ship cell', () => {
    const board = { ...emptyBoard(), ships: [ship('a', 2, 3, 4)] }
    const res = applyWorm(board, line.slice(1))
    expect(res.marks).toEqual([{ r: 3, c: 3 }])
    expect(res.hits.map((h) => h.coord)).toEqual([
      { r: 3, c: 4 },
      { r: 3, c: 5 },
    ])
    expect(res.sunk.map((s) => s.id)).toEqual(['a'])
    expect(viewOf(res.board)[3]?.slice(3, 6)).toEqual(['miss', 'sunk', 'sunk'])
    // Nothing off the line changes.
    expect(res.board.struck.flat().filter(Boolean)).toHaveLength(3)
  })

  it('works the same on either board: the human player’s dunes or the bot’s', () => {
    for (const target of ['player', 'ai'] as const) {
      let s = newGame([ship('p1', 2, 9, 0)], 5, { rocks: [] })
      const empty = { ...emptyBoard(), ships: [ship('x', 2, 9, 8)] }
      s = target === 'ai' ? { ...s, ai: empty } : { ...s, player: empty }
      s = quietRounds(s, WORM_INTERVAL)
      const struck = ofType(s.match.events as unknown as GameEvent[], 'worm-strike')
      expect(struck.length).toBeGreaterThan(0)
      const board = target === 'ai' ? s.ai : s.player
      for (const e of s.match.events) {
        if (e.type !== 'worm-strike' || e.target !== target) continue
        for (const m of e.marks) expect(viewOf(board)[m.r]?.[m.c]).toBe('miss')
      }
    }
  })

  it('leaves cells fired at before exactly as they were: no double marks, no double damage', () => {
    const board = strike({ ...emptyBoard(), ships: [ship('a', 3, 3, 3)] }, [
      { r: 3, c: 2 },
      { r: 3, c: 3 },
    ])
    const res = applyWorm(board, line.slice(0, 3))
    expect(res.marks).toEqual([])
    expect(res.hits.map((h) => h.coord)).toEqual([{ r: 3, c: 4 }])
    expect(res.board.struck.flat().filter(Boolean)).toHaveLength(3)
    // A second worm over the same line changes nothing at all.
    const again = applyWorm(res.board, line.slice(0, 3))
    expect(again).toEqual({ board: res.board, hits: [], marks: [], sunk: [] })
  })

  it('never marks a rock, even if handed a line over one', () => {
    const res = applyWorm(emptyBoard([{ r: 3, c: 3 }]), line.slice(0, 3))
    expect(res.marks).toEqual([
      { r: 3, c: 2 },
      { r: 3, c: 4 },
    ])
    expect(isStruck(res.board, { r: 3, c: 3 })).toBe(false)
  })

  it('a marked cell counts as fired: it cannot be fired at again', () => {
    const res = applyWorm(emptyBoard(), line.slice(0, 3))
    for (const m of res.marks) expect(fire(res.board, m)).toEqual({ ok: false, reason: 'repeat' })
    let s = newGame([ship('p1', 2, 9, 0)], 5, { rocks: [] })
    s = { ...s, ai: { ...res.board, ships: [ship('x', 2, 9, 8)] } }
    expect(playerFire(s, { r: 3, c: 2 })).toEqual({ ok: false, reason: 'repeat' })
  })

  it('the record checker rejects a strike whose marks or hits were tampered with', () => {
    let s = newGame(fleetFor(3, 4), 3)
    s = quietRounds(s, WORM_INTERVAL)
    expect(wormRecordErrors(s.match)).toEqual([])
    const tampered = {
      ...s.match,
      events: s.match.events.map((e) => (e.type === 'worm-strike' ? { ...e, marks: [] } : e)),
    }
    const marked = s.match.events.some((e) => e.type === 'worm-strike' && e.marks.length > 0)
    expect(marked).toBe(true)
    expect(wormRecordErrors(tampered).length).toBeGreaterThan(0)
  })
})

describe('rocks block the worm: no legal line', () => {
  it('every line touching a rock leaves no legal line, so pickWormLine draws nothing', () => {
    const board = emptyBoard(blockingRocks())
    expect(legalWormLines(board)).toEqual([])
    const rng = createRng(4)
    const before = rng.state
    expect(pickWormLine(rng, board)).toBeNull()
    expect(rng.state).toBe(before)
  })

  it('with rocks over every line, the strike is skipped, logged, and the count still resets', () => {
    const rocks = blockingRocks()
    let s = newGame([ship('p1', 2, 0, 0)], 2, { rocks: [] })
    s = { ...s, ai: { ...emptyBoard(rocks), ships: [ship('a', 2, 0, 0)] } }
    s = quietRounds(s, WORM_INTERVAL - 1)
    expect(s.wormSign.ai).toBeNull()
    const res = playerFire(s, emptyCell(s, 'ai', 40))
    if (!res.ok) throw new Error(res.reason)
    const skips = ofType(res.events, 'worm-skip')
    expect(skips).toHaveLength(1)
    expect(skips[0]).toMatchObject({ by: 'player', target: 'ai' })
    expect(ofType(res.events, 'worm-strike')).toHaveLength(0)
    expect(describeEvent(skips[0]!)).toBe('The worm finds nothing to take on the enemy dunes.')
    expect(movesUntilStrike(res.state.moves.player)).toBe(WORM_INTERVAL)
  })
})

describe('no clear line: the strike is skipped', () => {
  it('calls no sign, logs that the worm finds nothing, and still starts a fresh 5-move count', () => {
    const live = ship('live', 1, 0, 0)
    let s = newGame(fleetFor(3), 3, { rocks: [] })
    s = withAiBoard(s, [...blockingShips(), live], blockingCells())
    s = quietRounds(s, WORM_INTERVAL - 2)
    // The player's 4th move would call worm sign, but every line crosses a wreck.
    const fourth = playerFire(s, emptyCell(s, 'ai'))
    if (!fourth.ok) throw new Error(fourth.reason)
    expect(ofType(fourth.events, 'worm-warning')).toEqual([])
    expect(fourth.state.wormSign.ai).toBeNull()
    s = must(aiFire(fourth.state, emptyCell(fourth.state, 'player')))
    // The AI's own worm on the player's board is not affected.
    expect(s.wormSign.player).toHaveLength(3)

    const fifth = playerFire(s, emptyCell(s, 'ai'))
    if (!fifth.ok) throw new Error(fifth.reason)
    expect(fifth.events.map((e) => e.type)).toEqual(['shot', 'worm-skip'])
    const skip = fifth.events[1]!
    expect(skip).toEqual({ type: 'worm-skip', by: 'player', target: 'ai', warned: null })
    expect(describeEvent(skip)).toBe('The worm finds nothing to take on the enemy dunes.')
    expect(describeEvent(skip)).toContain('The worm finds nothing to take')
    expect(fifth.state.ai).toEqual(strike(s.ai, [ofType(fifth.events, 'shot')[0]!.coord]))
    expect(fifth.state.moves.player).toBe(WORM_INTERVAL)
    expect(movesUntilStrike(fifth.state.moves.player)).toBe(WORM_INTERVAL)
    expect(fifth.state.match.events.at(-1)).toMatchObject({ type: 'worm-skip', by: 'player' })

    // The count restarts: the next skip comes 5 moves later, not sooner and not never.
    s = must(aiFire(fifth.state, emptyCell(fifth.state, 'player')))
    const skips: number[] = []
    for (let i = 0; i < 2 * WORM_INTERVAL && s.phase !== 'over'; i++) {
      const res = playerFire(s, emptyCell(s, 'ai'))
      if (!res.ok) throw new Error(res.reason)
      if (ofType(res.events, 'worm-skip').length > 0) skips.push(res.state.moves.player)
      s = must(aiFire(res.state, emptyCell(res.state, 'player')))
    }
    expect(skips).toEqual([2 * WORM_INTERVAL, 3 * WORM_INTERVAL])
    expect(ofType(s.events, 'worm-strike').every((e) => e.target === 'player')).toBe(true)
  })

  it('a real match that wrecks every line skips the strike and still replays exactly', () => {
    // The player's fleet is the blocking pattern plus three ships the AI leaves alone.
    const live = [ship('l1', 2, 0, 0), ship('l2', 2, 9, 0), ship('l3', 2, 0, 9, 'v')]
    const liveCells = new Set(live.flatMap(cellsOf).map(key))
    const targets = blockingCells()
    let s = newGame([...blockingShips(), ...live], 77, { rocks: [] })
    const skips: { move: number; warned: boolean }[] = []
    for (let guard = 0; guard < 200 && skips.length < 2 && s.phase !== 'over'; guard++) {
      s = must(playerFire(s, emptyCell(s, 'ai', s.round)))
      const next =
        targets.find((p) => !isStruck(s.player, p)) ??
        WORM_LINES.flat().find((p) => !isStruck(s.player, p) && !liveCells.has(key(p)))!
      const res = aiFire(s, next)
      if (!res.ok) throw new Error(res.reason)
      for (const e of ofType(res.events, 'worm-skip')) {
        skips.push({ move: res.state.moves.ai, warned: e.warned !== null })
      }
      s = res.state
    }
    expect(s.phase).not.toBe('over')
    expect(s.player.ships.filter((p) => !p.id.startsWith('l')).every((p) => isSunk(s.player, p)))
    expect(skips).toHaveLength(2)
    expect(skips[1]!.move - skips[0]!.move).toBe(WORM_INTERVAL)
    expect(skips[1]!.warned).toBe(false)
    expect(wormRecordErrors(s.match)).toEqual([])
    expect(replayMatches(s.match)).toBe(true)
  })
})

describe('a ship sinks between the worm sign and the strike', () => {
  const warned: Coord[] = [
    { r: 3, c: 4 },
    { r: 4, c: 4 },
    { r: 5, c: 4 },
  ]

  /** The enemy has a 2-cell ship on row 5 that is one hit from sinking, under the sign. */
  function signedOverDamagedShip() {
    let s = newGame(fleetFor(21), 21, { rocks: [] })
    const target = ship('target', 2, 4, 4)
    s = withAiBoard(s, [target, ship('far', 3, 9, 0)], [{ r: 4, c: 4 }])
    s = quietRounds(s, WORM_INTERVAL - 1)
    expect(s.wormSign.ai).not.toBeNull()
    return { ...s, wormSign: { ...s.wormSign, ai: warned } }
  }

  it('the warned line is rechecked: the worm turns to a clear line and the log says so', () => {
    const s = signedOverDamagedShip()
    const res = playerFire(s, { r: 4, c: 5 })
    if (!res.ok) throw new Error(res.reason)
    expect(res.events.map((e) => e.type)).toEqual(['shot', 'worm-strike'])
    expect(res.events[0]).toMatchObject({ result: 'sunk' })
    const strikeEvent = ofType(res.events, 'worm-strike')[0]!
    expect(strikeEvent.warned).toEqual(warned)
    expect(strikeEvent.line).not.toEqual(warned)
    const afterShot = strike(s.ai, [{ r: 4, c: 5 }])
    expect(crossesWreck(afterShot, strikeEvent.line)).toBe(false)
    // The new line comes from the seeded RNG, so it is the same every time.
    expect(strikeEvent.line).toEqual(pickWormLine(createRng(s.rngState), afterShot))
    expect(playerFire(s, { r: 4, c: 5 })).toEqual(res)
    expect(describeEvent(strikeEvent)).toMatch(
      /^A wreck now lies under the worm sign near column E, so the worm turns away and rises near (row \d+|column [A-J])\. The worm sweeps (row \d+|column [A-J]) on the enemy dunes: \d+ hits?, \d+ empty\./,
    )
    expect(res.state.wormSign.ai).toBeNull()
    expect(movesUntilStrike(res.state.moves.player)).toBe(WORM_INTERVAL)
    expect(res.state.match.events.at(-1)).toMatchObject({ type: 'worm-strike', warned })
  })

  it('keeps the warned line when the sinking ship is not under it', () => {
    const s = {
      ...signedOverDamagedShip(),
      wormSign: {
        player: null,
        ai: [
          { r: 0, c: 7 },
          { r: 0, c: 8 },
          { r: 0, c: 9 },
        ],
      },
    }
    const res = playerFire(s, { r: 4, c: 5 })
    if (!res.ok) throw new Error(res.reason)
    const strikeEvent = ofType(res.events, 'worm-strike')[0]!
    expect(strikeEvent.line).toEqual(s.wormSign.ai)
    expect(strikeEvent.warned).toBeUndefined()
    expect(describeEvent(strikeEvent)).toBe(
      'The worm sweeps row 1 on the enemy dunes: 0 hits, 2 empty.',
    )
  })

  it('cancels the strike when the new wreck leaves no clear line, and the log says so', () => {
    // Every line crosses the blocking wrecks except those through column C, whose ship is afloat.
    const ships = [...blockingShips(), ship('live', 1, 0, 0)]
    const struck = blockingCells().filter((p) => !(p.r === 0 && p.c === 2))
    let s = newGame(fleetFor(5), 5, { rocks: [] })
    s = withAiBoard(s, ships, struck)
    const legal = legalWormLines(s.ai)
    expect(legal.length).toBeGreaterThan(0)
    expect(legal.every((l) => l.some((p) => p.c === 2))).toBe(true)
    s = quietRounds(s, WORM_INTERVAL - 1)
    const sign = s.wormSign.ai
    expect(sign).not.toBeNull()
    expect(overlapsWreck(s.ai, sign!)).toBe(false)
    expect(sign!.some((p) => p.c === 2)).toBe(true)

    const res = playerFire(s, { r: 0, c: 2 })
    if (!res.ok) throw new Error(res.reason)
    expect(res.events.map((e) => e.type)).toEqual(['shot', 'worm-skip'])
    const skip = res.events[1]!
    expect(skip).toEqual({ type: 'worm-skip', by: 'player', target: 'ai', warned: sign })
    const signName =
      sign![0]!.c === sign![1]!.c
        ? `column ${String.fromCharCode(65 + sign![0]!.c)}`
        : `row ${sign![0]!.r + 1}`
    expect(describeEvent(skip)).toBe(
      `A wreck now lies under the worm sign near ${signName} on the enemy dunes. The worm finds nothing to take, and it sinks back into the sand.`,
    )
    expect(res.state.wormSign.ai).toBeNull()
    expect(res.state.rngState).toBe(s.rngState)
    expect(movesUntilStrike(res.state.moves.player)).toBe(WORM_INTERVAL)
    expect(res.state.phase).toBe('ai-turn')
  })

  it('a turned strike in a real match replays exactly, and the record checker accepts it', () => {
    let found = false
    for (let seed = 1; seed <= 300 && !found; seed++) {
      const fleet = fleetFor(seed, seed)
      // Dry run: the AI's first sign does not depend on which afloat cells were hit before it.
      const dry = quietRounds(newGame(fleet, seed), WORM_INTERVAL - 1)
      const sign = dry.wormSign.player
      const victim = fleet.find((p) => cellsOf(p).some((c) => sign?.some((q) => key(q) === key(c))))
      if (!sign || !victim || victim.size - 1 > WORM_INTERVAL - 1) continue
      const cells = cellsOf(victim)
      let s = newGame(fleet, seed)
      for (let i = 0; i < WORM_INTERVAL; i++) {
        s = must(playerFire(s, emptyCell(s, 'ai', 50 + i * 3)))
        const shot =
          i < cells.length - 1
            ? cells[i]!
            : i === WORM_INTERVAL - 1
              ? cells.at(-1)!
              : emptyCell(s, 'player', 50 + i * 3)
        if (isStruck(s.player, shot)) break
        s = must(aiFire(s, shot))
        if (i === WORM_INTERVAL - 2) expect(s.wormSign.player).toEqual(sign)
      }
      const turned = ofType(s.events, 'worm-strike').find((e) => e.by === 'ai' && e.warned)
      if (!turned) continue
      found = true
      expect(turned.warned).toEqual(sign)
      expect(crossesWreck(s.player, turned.line)).toBe(false)
      expect(wormRecordErrors(s.match)).toEqual([])
      expect(replayMatches(s.match)).toBe(true)
      expect(replayMatch(s.match)?.events).toEqual(s.events)

      // Tampered records are caught: a strike over the wreck, or a turn the sign did not need.
      const overWreck = s.match.events.map((e) =>
        e.type === 'worm-strike' && e.warned ? { ...e, line: e.warned, warned: undefined } : e,
      )
      expect(wormRecordErrors({ ...s.match, events: overWreck }).join()).toContain(
        'strike on player crosses a wreck',
      )
      const needless = s.match.events.map((e) =>
        e.type === 'worm-strike' && !e.warned && e.by === 'player' ? { ...e, warned: e.line } : e,
      )
      expect(wormRecordErrors({ ...s.match, events: needless }).join()).toContain(
        'left a sign that crosses no wreck',
      )
    }
    expect(found).toBe(true)
  })
})

describe('replay determinism', () => {
  it('replays reproduce every worm sign, turned strike, skip and mark across many seeded matches', () => {
    let marks = 0
    for (let seed = 0; seed < 60; seed++) {
      let s = newGame(fleetFor(seed, seed + 3), seed)
      const aim = createRng(seed + 11)
      while (s.phase !== 'over') {
        const board = s.phase === 'player-turn' ? s.ai : s.player
        const open = WORM_LINES.flat().filter((p) => !isStruck(board, p))
        const coord = open[aim.int(open.length)]!
        s = must(s.phase === 'player-turn' ? playerFire(s, coord) : aiFire(s, coord))
      }
      const replayed = replayMatch(s.match)
      expect(replayed?.match.events).toEqual(s.match.events)
      expect(replayed?.player).toEqual(s.player)
      expect(replayed?.ai).toEqual(s.ai)
      expect(wormRecordErrors(s.match)).toEqual([])
      // Worm-marked sand is in the record and shows as a miss on the replayed board.
      for (const e of s.match.events) {
        if (e.type !== 'worm-strike') continue
        marks += e.marks.length
        const board = e.target === 'ai' ? replayed!.ai : replayed!.player
        for (const m of e.marks) expect(viewOf(board)[m.r]?.[m.c]).toBe('miss')
      }
    }
    expect(marks).toBeGreaterThan(0)
  })
})
