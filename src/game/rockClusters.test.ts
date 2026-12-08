import { describe, expect, it } from 'vitest'
import { applyWorm } from './worm'
import { emptyBoard, randomFleet, viewOf } from './board'
import { FLEET } from './fleet'
import { createRng } from './rng'
import type { ClusterShape, QuarterTurns } from './rockClusters'
import {
  boulderState,
  CANONICAL_CELLS,
  CLUSTER_SHAPES,
  clusterAt,
  findClusters,
  largestCluster,
  matchShape,
  normalize,
  rockClusters,
  transformCells,
} from './rockClusters'
import { rocksForSeed } from './rocks'
import type { Coord } from './types'

/** Parses a little picture ("#" = rock) into cells, so shapes read as they look. */
const draw = (...rows: string[]): Coord[] =>
  rows.flatMap((row, r) => [...row].flatMap((ch, c) => (ch === '#' ? [{ r, c }] : [])))

const at = (cells: readonly Coord[], dr: number, dc: number) =>
  cells.map(({ r, c }) => ({ r: r + dr, c: c + dc }))

const keys = (cells: readonly Coord[]) => cells.map(({ r, c }) => `${r},${c}`).sort()

describe('cluster detection', () => {
  it('orthogonal neighbours merge; diagonal neighbours stay apart', () => {
    const rocks = draw('##..#', '.#..#', '...#.', '#....')
    expect(findClusters(rocks).map(keys)).toEqual([
      keys(draw('##', '.#')),
      keys(at(draw('#', '#'), 0, 4)),
      ['2,3'],
      ['3,0'],
    ])
    expect(largestCluster(rocks)).toBe(3)
    expect(largestCluster([])).toBe(0)
  })

  it('does not wrap a cluster around the board edge', () => {
    const rocks = [
      { r: 0, c: 9 },
      { r: 1, c: 0 },
    ]
    expect(findClusters(rocks)).toHaveLength(2)
  })

  it('clusterAt returns the whole boulder of a rock, and nothing for open sand', () => {
    const rocks = draw('###', '...', '..#')
    expect(keys(clusterAt(rocks, { r: 0, c: 1 }))).toEqual(['0,0', '0,1', '0,2'])
    expect(clusterAt(rocks, { r: 1, c: 1 })).toEqual([])
  })
})

describe('cluster shapes', () => {
  // Each shape drawn in some orientation other than its canonical one, where it has one.
  const examples: [ClusterShape, Coord[]][] = [
    ['single', draw('#')],
    ['domino', draw('#', '#')],
    ['line3', draw('#', '#', '#')],
    ['l3', draw('##', '#.')],
    ['line4', draw('#', '#', '#', '#')],
    ['square', draw('##', '##')],
    ['l4', draw('###', '#..')],
    ['l4', draw('.#', '.#', '##')],
    ['t4', draw('#.', '##', '#.')],
    ['s4', draw('#.', '##', '.#')],
    ['s4', draw('##.', '.##')],
  ]

  it.each(examples)('detects %s', (shape, cells) => {
    expect(matchShape(at(cells, 3, 4))?.shape).toBe(shape)
  })

  it('names every 1-4 cell polyomino in all 8 poses, and the pose reproduces the cells', () => {
    for (const shape of CLUSTER_SHAPES) {
      for (const flip of [false, true]) {
        for (const turns of [0, 1, 2, 3] as QuarterTurns[]) {
          const cells = transformCells(CANONICAL_CELLS[shape], turns, flip)
          const pose = matchShape(at(cells, 5, 2))
          expect(pose?.shape).toBe(shape)
          expect(transformCells(CANONICAL_CELLS[shape], pose!.turns, pose!.flip)).toEqual(cells)
        }
      }
    }
  })

  it('covers all 28 fixed shapes of 1 to 4 cells', () => {
    const fixed = new Set(
      CLUSTER_SHAPES.flatMap((shape) =>
        [false, true].flatMap((flip) =>
          ([0, 1, 2, 3] as const).map((t) =>
            keys(transformCells(CANONICAL_CELLS[shape], t, flip)).join(' '),
          ),
        ),
      ),
    )
    expect(fixed.size).toBe(28)
  })

  it('rejects groups of 5 and disconnected sets', () => {
    expect(matchShape(draw('#####'))).toBeNull()
    expect(matchShape(draw('#.#'))).toBeNull()
  })

  it('turns clockwise on screen after mirroring, like CSS rotate() scaleX(-1)', () => {
    const l4 = CANONICAL_CELLS.l4
    expect(normalize(l4)).toEqual(draw('#.', '#.', '##'))
    expect(transformCells(l4, 1, false)).toEqual(draw('###', '#..'))
    expect(transformCells(l4, 0, true)).toEqual(draw('.#', '.#', '##'))
    expect(transformCells(l4, 2, false)).toEqual(draw('##', '.#', '.#'))
  })

  it('rockClusters gives each boulder its bounding box and pose', () => {
    const rocks = at(draw('#..', '###'), 6, 7)
    const [cluster] = rockClusters(rocks)
    expect(cluster).toMatchObject({
      shape: 'l4',
      origin: { r: 6, c: 7 },
      rows: 2,
      cols: 3,
    })
    expect(transformCells(CANONICAL_CELLS.l4, cluster!.turns, cluster!.flip)).toEqual(
      draw('#..', '###'),
    )
  })

  it('draws an oversized hand-made group as single rocks so every cell still shows a boulder', () => {
    const clusters = rockClusters(draw('#####'))
    expect(clusters).toHaveLength(5)
    expect(clusters.every((c) => c.shape === 'single' && c.rows === 1 && c.cols === 1)).toBe(true)
  })

  it('every generated layout splits into known shapes', () => {
    for (let seed = 0; seed < 300; seed++) {
      const rocks = rocksForSeed(seed)
      const clusters = rockClusters(rocks)
      expect(clusters.flatMap((c) => c.cells)).toHaveLength(rocks.length)
      for (const c of clusters) expect(matchShape(c.cells)?.shape).toBe(c.shape)
    }
  })
})

describe('boulder labels', () => {
  const rocks = draw('##.', '.#.', '...', '..#')

  it('names the cell as a blocked boulder and lists the rest of its boulder', () => {
    expect(boulderState(rocks, { r: 3, c: 2 })).toBe('boulder, blocked')
    expect(boulderState(rocks, { r: 0, c: 0 })).toBe('boulder, blocked, joined with B1 and B2')
    expect(boulderState(draw('##'), { r: 0, c: 1 })).toBe('boulder, blocked, joined with A1')
  })

  it('a wasted shot cracks only that cell', () => {
    expect(boulderState(rocks, { r: 0, c: 1 }, true)).toBe(
      'boulder, blocked, shot wasted, cracked, joined with A1 and B2',
    )
    expect(boulderState(draw('###', '.#'), { r: 1, c: 1 })).toBe(
      'boulder, blocked, joined with A1, B1 and C1',
    )
  })
})

describe('the worm and rocks', () => {
  it('a worm passing over a boulder leaves every rock cell untouched', () => {
    const rocks = draw('###', '.#')
    const board = { ...emptyBoard(rocks), ships: randomFleet(createRng(3), FLEET, rocks) }
    const line = [
      { r: 0, c: 0 },
      { r: 0, c: 1 },
      { r: 0, c: 2 },
    ]
    const { board: after, hits } = applyWorm(board, line)
    expect(hits).toEqual([])
    for (const { r, c } of rocks) {
      expect(after.struck[r]![c]).toBe(false)
      expect(viewOf(after)[r]![c]).toBe('rock')
    }
    expect(after.rocks).toEqual(rocks)
  })
})
