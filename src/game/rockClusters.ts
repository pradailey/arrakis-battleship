import { coordLabel } from './messages'
import type { Coord } from './types'
import { BOARD_SIZE } from './types'

/** Orthogonally touching rocks merge into one boulder of at most this many cells. */
export const MAX_CLUSTER = 4

/** Every polyomino of 1 to 4 cells, up to rotation and mirroring. */
export type ClusterShape =
  'single' | 'domino' | 'line3' | 'l3' | 'line4' | 'square' | 'l4' | 't4' | 's4'

export const CLUSTER_SHAPES: readonly ClusterShape[] = [
  'single',
  'domino',
  'line3',
  'l3',
  'line4',
  'square',
  'l4',
  't4',
  's4',
]

const cells = (...pairs: [c: number, r: number][]): Coord[] => pairs.map(([c, r]) => ({ r, c }))

/** The cells each shape's art is drawn for, before any turn or mirror. */
export const CANONICAL_CELLS: Record<ClusterShape, readonly Coord[]> = {
  single: cells([0, 0]),
  domino: cells([0, 0], [1, 0]),
  line3: cells([0, 0], [1, 0], [2, 0]),
  l3: cells([0, 0], [0, 1], [1, 1]),
  line4: cells([0, 0], [1, 0], [2, 0], [3, 0]),
  square: cells([0, 0], [1, 0], [0, 1], [1, 1]),
  l4: cells([0, 0], [0, 1], [0, 2], [1, 2]),
  t4: cells([0, 0], [1, 0], [2, 0], [1, 1]),
  s4: cells([1, 0], [2, 0], [0, 1], [1, 1]),
}

/** Clockwise quarter turns, applied after an optional left-right mirror (as CSS `rotate() scaleX(-1)`). */
export type QuarterTurns = 0 | 1 | 2 | 3
export type ArtPose = {
  readonly shape: ClusterShape
  readonly turns: QuarterTurns
  readonly flip: boolean
}

export type RockCluster = ArtPose & {
  /** Cells in reading order (row by row). */
  readonly cells: readonly Coord[]
  /** Top-left corner and size of the bounding box. */
  readonly origin: Coord
  readonly rows: number
  readonly cols: number
}

const keyOf = ({ r, c }: Coord) => r * BOARD_SIZE + c
const byReadingOrder = (a: Coord, b: Coord) => a.r - b.r || a.c - b.c

/** Shifts cells so the bounding box starts at 0,0, in reading order. */
export function normalize(list: readonly Coord[]): Coord[] {
  const minR = Math.min(...list.map((p) => p.r))
  const minC = Math.min(...list.map((p) => p.c))
  return list.map(({ r, c }) => ({ r: r - minR, c: c - minC })).sort(byReadingOrder)
}

/** Mirrors (x → -x) when `flip`, then turns clockwise on screen ((x, y) → (-y, x)) `turns` times. */
export function transformCells(
  list: readonly Coord[],
  turns: QuarterTurns,
  flip: boolean,
): Coord[] {
  let out = list.map(({ r, c }) => ({ x: flip ? -c : c, y: r }))
  for (let i = 0; i < turns; i++) out = out.map(({ x, y }) => ({ x: -y, y: x }))
  return normalize(out.map(({ x, y }) => ({ r: y, c: x })))
}

const sameCells = (a: readonly Coord[], b: readonly Coord[]) =>
  a.length === b.length && a.every((p, i) => p.r === b[i]!.r && p.c === b[i]!.c)

const POSES: readonly { turns: QuarterTurns; flip: boolean }[] = [false, true].flatMap((flip) =>
  ([0, 1, 2, 3] as const).map((turns) => ({ turns, flip })),
)

/** Key for a set of cells, independent of where they sit: rows of "#" and "." joined by "/". */
export function layoutKey(list: readonly Coord[]): string {
  const cells = normalize(list)
  const rows = Math.max(...cells.map((p) => p.r)) + 1
  const cols = Math.max(...cells.map((p) => p.c)) + 1
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) =>
      cells.some((p) => p.r === r && p.c === c) ? '#' : '.',
    ).join(''),
  ).join('/')
}

/** The distinct orientations of a shape (1 for the square, up to 8 for the L of 4). */
export function fixedPoses(shape: ClusterShape): (ArtPose & { readonly key: string })[] {
  const seen = new Map<string, ArtPose & { readonly key: string }>()
  for (const { turns, flip } of POSES) {
    const key = layoutKey(transformCells(CANONICAL_CELLS[shape], turns, flip))
    if (!seen.has(key)) seen.set(key, { shape, turns, flip, key })
  }
  return [...seen.values()]
}

/** Art file name for a pose, e.g. "l4-1m" for the L of 4 mirrored and turned once. */
export const artName = ({ shape, turns, flip }: ArtPose): string =>
  `${shape}-${turns}${flip ? 'm' : ''}`

/** Which art fits these cells, and how to turn it. Null for more than 4 cells or a disconnected set. */
export function matchShape(list: readonly Coord[]): ArtPose | null {
  const target = normalize(list)
  for (const shape of CLUSTER_SHAPES) {
    const canonical = CANONICAL_CELLS[shape]
    if (canonical.length !== target.length) continue
    for (const { turns, flip } of POSES) {
      if (sameCells(transformCells(canonical, turns, flip), target)) return { shape, turns, flip }
    }
  }
  return null
}

/** Groups rocks that touch up, down, left or right. Diagonal neighbours stay apart. */
export function findClusters(rocks: readonly Coord[]): Coord[][] {
  const index = new Map(rocks.map((rock) => [keyOf(rock), rock]))
  const seen = new Set<number>()
  const groups: Coord[][] = []
  for (const start of [...rocks].sort(byReadingOrder)) {
    if (seen.has(keyOf(start))) continue
    const group: Coord[] = []
    const stack = [start]
    seen.add(keyOf(start))
    while (stack.length > 0) {
      const cell = stack.pop()!
      group.push(cell)
      for (const [dr, dc] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const r = cell.r + dr
        const c = cell.c + dc
        if (r < 0 || c < 0 || r >= BOARD_SIZE || c >= BOARD_SIZE) continue
        const next = index.get(keyOf({ r, c }))
        if (next && !seen.has(keyOf(next))) {
          seen.add(keyOf(next))
          stack.push(next)
        }
      }
    }
    groups.push(group.sort(byReadingOrder))
  }
  return groups
}

export const largestCluster = (rocks: readonly Coord[]): number =>
  Math.max(0, ...findClusters(rocks).map((g) => g.length))

/**
 * Boulders to draw. A group that matches no shape (only possible with hand-made layouts of more
 * than 4 touching rocks) is drawn as single rocks, so every rock cell still shows a boulder.
 */
export function rockClusters(rocks: readonly Coord[]): RockCluster[] {
  return findClusters(rocks).flatMap((group) => {
    const pose = matchShape(group)
    const parts = pose ? [{ group, pose }] : group.map((cell) => ({ group: [cell], pose: null }))
    return parts.map(({ group: part, pose: p }) => {
      const rs = part.map((cell) => cell.r)
      const cs = part.map((cell) => cell.c)
      const origin = { r: Math.min(...rs), c: Math.min(...cs) }
      return {
        ...(p ?? { shape: 'single' as const, turns: 0 as const, flip: false }),
        cells: part,
        origin,
        rows: Math.max(...rs) - origin.r + 1,
        cols: Math.max(...cs) - origin.c + 1,
      }
    })
  })
}

/** The cluster a rock belongs to, or an empty list if the cell is not a rock. */
export function clusterAt(rocks: readonly Coord[], coord: Coord): readonly Coord[] {
  return findClusters(rocks).find((g) => g.some((p) => p.r === coord.r && p.c === coord.c)) ?? []
}

const listCoords = (list: readonly string[]) =>
  list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`

/**
 * Screen-reader state for a rock cell, after its coordinate: "boulder, blocked", then
 * "shot wasted, cracked" once fired on, then the other cells of the same boulder.
 */
export function boulderState(rocks: readonly Coord[], coord: Coord, wasted = false): string {
  const others = clusterAt(rocks, coord)
    .filter((p) => p.r !== coord.r || p.c !== coord.c)
    .map(coordLabel)
  return [
    'boulder, blocked',
    ...(wasted ? ['shot wasted, cracked'] : []),
    ...(others.length > 0 ? [`joined with ${listCoords(others)}`] : []),
  ].join(', ')
}
