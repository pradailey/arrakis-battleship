import type { Board, BoardView, Coord, GameState, PowerId, PowerTarget, Rng, Side } from '../game'
import {
  BOARD_SIZE,
  isSunk,
  movesUntilCharge,
  POWER_MAX_CHARGES,
  powerArea,
  powerBlocked,
  powerOf,
  viewOf,
  thumperBlocked,
} from '../game'
import type { Difficulty } from './ai'
import { chooseShot } from './ai'

export type AiMove =
  | { readonly kind: 'shot'; readonly coord: Coord }
  | { readonly kind: 'power'; readonly target: PowerTarget }

/** Placements that cover a known hit are this much likelier than ones that don't. */
const HIT_WEIGHT = 12
/**
 * Hard holds a charge until a target is expected to hit at least this many ship cells, or until
 * holding it would waste the next charge (see holdWastesCharge).
 */
export const HARD_MIN_GAIN = 2.2

const cellAt = (view: BoardView, { r, c }: Coord) => view[r]?.[c]

/**
 * Probability heatmap over the board the AI attacks: for each unknown cell, the expected number
 * of afloat ship cells there. Each afloat ship (sizes are public: sunk ships are announced) is
 * spread over every placement that fits the view, i.e. covers no miss, rock or sunk cell;
 * placements through known hits are weighted up, as a hunting player would.
 */
export function shipHeatmap(view: BoardView, afloat: readonly number[]): number[][] {
  const heat = Array.from({ length: BOARD_SIZE }, () => Array<number>(BOARD_SIZE).fill(0))
  for (const size of afloat) {
    const placements: { cells: Coord[]; weight: number }[] = []
    let total = 0
    for (const horizontal of [true, false]) {
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const cells = Array.from({ length: size }, (_, i) =>
            horizontal ? { r, c: c + i } : { r: r + i, c },
          )
          let hits = 0
          let fits = true
          for (const cell of cells) {
            const v = cellAt(view, cell)
            if (v === 'hit') hits++
            else if (v !== 'unknown') {
              fits = false
              break
            }
          }
          if (!fits) continue
          const weight = 1 + HIT_WEIGHT * hits
          placements.push({ cells, weight })
          total += weight
        }
      }
    }
    if (total === 0) continue
    for (const { cells, weight } of placements) {
      for (const cell of cells) {
        if (cellAt(view, cell) === 'unknown') heat[cell.r]![cell.c]! += weight / total
      }
    }
  }
  return heat.map((row) => row.map((p) => Math.min(1, p)))
}

/** Sizes of `board`'s ships still afloat. */
export const afloatSizes = (board: Board): number[] =>
  board.ships.filter((s) => !isSunk(board, s)).map((s) => s.size)

/** Every distinct target for a power: each cell, and both orientations for the lasgun. */
export function powerTargets(power: PowerId): PowerTarget[] {
  const targets: PowerTarget[] = []
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (power === 'lasgun') {
        targets.push({ coord: { r, c }, orientation: 'h' }, { coord: { r, c }, orientation: 'v' })
      } else {
        targets.push({ coord: { r, c } })
      }
    }
  }
  return targets
}

/** True if the power would fire at least one new cell (not a rock, not fired on before). */
export function isUsefulTarget(view: BoardView, power: PowerId, target: PowerTarget): boolean {
  return powerArea(power, target).some((cell) => cellAt(view, cell) === 'unknown')
}

/**
 * Every target the AI may aim at on `enemy`: it fires at least one new cell, and a Thumper's area
 * does not touch a sunken wreck (unless every centre does, see thumperBlocked).
 */
export function legalPowerTargets(view: BoardView, enemy: Board, power: PowerId): PowerTarget[] {
  return powerTargets(power).filter(
    (t) => isUsefulTarget(view, power, t) && !thumperBlocked(power, enemy, t),
  )
}

export type ScoredTarget = { target: PowerTarget; gain: number }

/** Expected new enemy hits for every legal target, from the heatmap. */
export function scoreTargets(view: BoardView, heat: number[][], enemy: Board, power: PowerId) {
  return legalPowerTargets(view, enemy, power).map((target): ScoredTarget => {
    const gain = powerArea(power, target).reduce(
      (sum, cell) => sum + (cellAt(view, cell) === 'unknown' ? (heat[cell.r]?.[cell.c] ?? 0) : 0),
      0,
    )
    return { target, gain }
  })
}

/** Hard's pick: the target with the most expected new hits. */
export const bestPowerTarget = (scored: readonly ScoredTarget[]): ScoredTarget | null =>
  scored.reduce<ScoredTarget | null>((a, b) => (a === null || b.gain > a.gain ? b : a), null)

/**
 * Easy's pick: a random legal target. It knows nothing about where the enemy ships are, but it
 * does not plant a thumper half off the board while a full 3x3 area is left (it falls back to any
 * legal target). Without that, Easy Fremen lose about 61% of Easy-vs-Easy matches (see DESIGN.md).
 */
export function randomPowerTarget(
  view: BoardView,
  enemy: Board,
  power: PowerId,
  rng: Rng,
): PowerTarget | null {
  const legal = legalPowerTargets(view, enemy, power)
  const full = legal.filter((t) => powerArea(power, t).length === 9)
  const pool = full.length > 0 ? full : legal
  return pool[rng.int(pool.length)] ?? null
}

/** True if `side` holds the most charges and its next move would earn one, which would be lost. */
export const holdWastesCharge = (state: GameState, side: Side): boolean =>
  state.charges[side] >= POWER_MAX_CHARGES && movesUntilCharge(state.moves[side]) === 1

/**
 * The AI's move for `side`: its faction's special while it holds a charge (one per
 * POWER_RECHARGE_MOVES moves, as for the user), otherwise a normal shot. Easy fires each charge at
 * a random legal target as soon as it has one (see randomPowerTarget). Hard fires at the best
 * heatmap target once it is worth HARD_MIN_GAIN expected hits, or when holding would waste a charge.
 */
export function chooseAiMove(
  state: GameState,
  side: Side,
  difficulty: Difficulty,
  rng: Rng,
): AiMove {
  const enemy = side === 'player' ? state.ai : state.player
  const view = viewOf(enemy)
  if (powerBlocked(state, side) === null) {
    const power = powerOf(state, side)
    if (difficulty === 'easy') {
      const target = randomPowerTarget(view, enemy, power, rng)
      if (target) return { kind: 'power', target }
    } else {
      const pick = bestPowerTarget(
        scoreTargets(view, shipHeatmap(view, afloatSizes(enemy)), enemy, power),
      )
      if (pick && (pick.gain >= HARD_MIN_GAIN || holdWastesCharge(state, side)))
        return { kind: 'power', target: pick.target }
    }
  }
  return { kind: 'shot', coord: chooseShot(view, difficulty, rng) }
}
