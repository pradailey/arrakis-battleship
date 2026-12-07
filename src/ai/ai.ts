import type { BoardView, Coord, Rng } from '../game'
import { BOARD_SIZE } from '../game'

export type Difficulty = 'easy' | 'hard'

const DIRS: readonly Coord[] = [
  { r: -1, c: 0 },
  { r: 1, c: 0 },
  { r: 0, c: -1 },
  { r: 0, c: 1 },
]

const cellAt = (view: BoardView, { r, c }: Coord) => view[r]?.[c]
const isUnknown = (view: BoardView, coord: Coord) => cellAt(view, coord) === 'unknown'

export function unknownCells(view: BoardView): Coord[] {
  const cells: Coord[] = []
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) if (isUnknown(view, { r, c })) cells.push({ r, c })
  }
  return cells
}

const pick = (cells: readonly Coord[], rng: Rng): Coord => {
  const cell = cells[rng.int(cells.length)]
  if (!cell) throw new Error('No cells to choose from')
  return cell
}

/** Cells to probe around unsunk hits. Lines of 2+ hits are extended first. */
export function targetCandidates(view: BoardView): Coord[] {
  const hits: Coord[] = []
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) if (cellAt(view, { r, c }) === 'hit') hits.push({ r, c })
  }
  if (hits.length === 0) return []

  const lineEnds: Coord[] = []
  for (const hit of hits) {
    for (const d of DIRS) {
      const back = { r: hit.r - d.r, c: hit.c - d.c }
      const ahead = { r: hit.r + d.r, c: hit.c + d.c }
      if (cellAt(view, back) === 'hit' && cellAt(view, ahead) !== 'hit') {
        if (isUnknown(view, ahead)) lineEnds.push(ahead)
      }
    }
  }
  if (lineEnds.length > 0) return lineEnds

  return hits.flatMap((hit) =>
    DIRS.map((d) => ({ r: hit.r + d.r, c: hit.c + d.c })).filter((n) => isUnknown(view, n)),
  )
}

/** Picks a legal (in-bounds, never-fired) cell. Throws only if the board has no unknown cells. */
export function chooseShot(view: BoardView, difficulty: Difficulty, rng: Rng): Coord {
  const open = unknownCells(view)
  if (open.length === 0) throw new Error('No legal shots left')
  if (difficulty === 'easy') return pick(open, rng)

  const targets = targetCandidates(view)
  if (targets.length > 0) return pick(targets, rng)

  const parity = open.filter(({ r, c }) => (r + c) % 2 === 0)
  return pick(parity.length > 0 ? parity : open, rng)
}
