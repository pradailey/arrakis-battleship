import type { Board, BoardView, Coord, GameState, PowerId, PowerTarget, Rng, Side } from '../game'
import {
  BOARD_SIZE,
  hitsOwnFleet,
  isStruck,
  isSunk,
  powerArea,
  powerBlocked,
  powerOf,
  shipAt,
  viewOf,
} from '../game'
import type { Difficulty } from './ai'
import { chooseShot } from './ai'

export type AiMove =
  | { readonly kind: 'shot'; readonly coord: Coord }
  | { readonly kind: 'power'; readonly target: PowerTarget }

/** Placements that cover a known hit are this much likelier than ones that don't. */
const HIT_WEIGHT = 12
/**
 * Hard only fires the thumper over its own ships if the area's expected enemy hits beat the best
 * clean area by more than the own cells it would lose plus this margin.
 */
export const FRIENDLY_MARGIN = 1
/** Hard holds its special until a target is expected to hit at least this many ship cells... */
export const HARD_MIN_GAIN = 2.2
/** ...or until it has made this many moves, whichever comes first. */
export const HARD_LATEST_MOVE = 18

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

/** The user's own afloat ship cells the power would take (thumper only). */
export function friendlyLoss(own: Board, power: PowerId, target: PowerTarget): number {
  if (!hitsOwnFleet(power)) return 0
  return powerArea(power, target).filter((cell) => shipAt(own, cell) && !isStruck(own, cell)).length
}

export type ScoredTarget = { target: PowerTarget; gain: number; friendly: number }

/** Expected new enemy hits for every useful target, from the heatmap. */
export function scoreTargets(view: BoardView, heat: number[][], own: Board, power: PowerId) {
  return powerTargets(power)
    .filter((t) => isUsefulTarget(view, power, t))
    .map((target): ScoredTarget => {
      const gain = powerArea(power, target).reduce(
        (sum, cell) => sum + (cellAt(view, cell) === 'unknown' ? (heat[cell.r]?.[cell.c] ?? 0) : 0),
        0,
      )
      return { target, gain, friendly: friendlyLoss(own, power, target) }
    })
}

const best = (scored: readonly ScoredTarget[]): ScoredTarget | null =>
  scored.reduce<ScoredTarget | null>((a, b) => (a === null || b.gain > a.gain ? b : a), null)

/**
 * Hard's pick: the target with the most expected new hits. For the thumper, areas over its own
 * afloat ships are avoided unless they beat the best clean area by more than the cells it would
 * lose plus FRIENDLY_MARGIN.
 */
export function bestPowerTarget(scored: readonly ScoredTarget[]): ScoredTarget | null {
  const top = best(scored)
  if (!top || top.friendly === 0) return top
  const clean = best(scored.filter((s) => s.friendly === 0))
  if (!clean) return top
  return top.gain > clean.gain + top.friendly + FRIENDLY_MARGIN ? top : clean
}

/**
 * Easy's pick: a random target that fires at least one new cell. It knows nothing about where the
 * enemy ships are, but it does not plant a thumper on its own ships or half off the board while
 * any other legal target is left (it falls back to any legal target). Without that, Easy Fremen
 * lose about 61% of Easy-vs-Easy matches (see DESIGN.md).
 */
export function randomPowerTarget(
  view: BoardView,
  own: Board,
  power: PowerId,
  rng: Rng,
): PowerTarget | null {
  const useful = powerTargets(power).filter((t) => isUsefulTarget(view, power, t))
  const sensible = useful.filter(
    (t) => powerArea(power, t).length === 9 && friendlyLoss(own, power, t) === 0,
  )
  const pool = sensible.length > 0 ? sensible : useful
  return pool[rng.int(pool.length)] ?? null
}

/**
 * The AI's move for `side`: its faction's special once it is unlocked (after its 10th move) and
 * unspent, otherwise a normal shot. Easy fires the special at a random legal target as soon as it
 * can (see randomPowerTarget). Hard waits for a target worth HARD_MIN_GAIN expected hits (or until HARD_LATEST_MOVE).
 */
export function chooseAiMove(
  state: GameState,
  side: Side,
  difficulty: Difficulty,
  rng: Rng,
): AiMove {
  const enemy = side === 'player' ? state.ai : state.player
  const own = side === 'player' ? state.player : state.ai
  const view = viewOf(enemy)
  if (powerBlocked(state, side) === null) {
    const power = powerOf(state, side)
    if (difficulty === 'easy') {
      const target = randomPowerTarget(view, own, power, rng)
      if (target) return { kind: 'power', target }
    } else {
      const pick = bestPowerTarget(
        scoreTargets(view, shipHeatmap(view, afloatSizes(enemy)), own, power),
      )
      const late = state.moves[side] + 1 >= HARD_LATEST_MOVE
      if (pick && (pick.gain >= HARD_MIN_GAIN || late))
        return { kind: 'power', target: pick.target }
    }
  }
  return { kind: 'shot', coord: chooseShot(view, difficulty, rng) }
}
