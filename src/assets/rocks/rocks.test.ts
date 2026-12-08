import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  artName,
  CANONICAL_CELLS,
  CLUSTER_SHAPES,
  fixedPoses,
  layoutKey,
  matchShape,
  rockClusters,
  rocksForSeed,
  transformCells,
} from '../../game'
import { ROCK_ART, rockArtFor } from '.'

const dir = new URL('./', import.meta.url)
const svgs = readdirSync(dir).filter((f) => f.endsWith('.svg'))

describe('boulder art', () => {
  it('has one file for every orientation of all 9 cluster shapes (28 layouts)', () => {
    expect(CLUSTER_SHAPES).toHaveLength(9)
    const names = CLUSTER_SHAPES.flatMap((s) => fixedPoses(s).map(artName))
    expect(names).toHaveLength(28)
    expect(svgs.sort()).toEqual(names.map((n) => `${n}.svg`).sort())
    expect(Object.keys(ROCK_ART)).toHaveLength(28)
  })

  it('each file is drawn for the cells its name says, with one cell per 100 units', () => {
    for (const shape of CLUSTER_SHAPES) {
      for (const pose of fixedPoses(shape)) {
        const svg = readFileSync(new URL(`${artName(pose)}.svg`, dir), 'utf8')
        const cells = transformCells(CANONICAL_CELLS[shape], pose.turns, pose.flip)
        expect(svg).toContain(`data-layout="${layoutKey(cells)}"`)
        const rows = Math.max(...cells.map((p) => p.r)) + 1
        const cols = Math.max(...cells.map((p) => p.c)) + 1
        expect(svg).toContain(`viewBox="0 0 ${cols * 100} ${rows * 100}"`)
        expect(svg).toContain('preserveAspectRatio="none"')
        expect(svg).toContain('original art')
      }
    }
  })

  it('picks the art drawn for the exact layout of each cluster, wherever it sits', () => {
    for (const shape of CLUSTER_SHAPES) {
      for (const pose of fixedPoses(shape)) {
        const cells = transformCells(CANONICAL_CELLS[shape], pose.turns, pose.flip).map(
          ({ r, c }) => ({ r: r + 4, c: c + 3 }),
        )
        const url = rockArtFor(cells)
        expect(url).toBe(ROCK_ART[pose.key])
        expect(artName(matchShape(cells)!)).toBe(artName(pose))
      }
    }
    expect(new Set(Object.values(ROCK_ART)).size).toBe(28)
  })

  it('every boulder in generated layouts has art', () => {
    for (let seed = 0; seed < 300; seed++) {
      for (const cluster of rockClusters(rocksForSeed(seed))) {
        expect(ROCK_ART[layoutKey(cluster.cells)]).toBeDefined()
      }
    }
  })
})
