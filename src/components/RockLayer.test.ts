import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ROCK_ART } from '../assets/rocks'
import type { Coord } from '../game'
import { Grid, RockMarker } from './Grid'
import { RockLayer } from './RockLayer'

const decode = (html: string) => html.replace(/&#x27;/g, "'").replace(/&amp;/g, '&')

describe('RockLayer', () => {
  // An L of 3 at A1, a T of 4 at F5, a single at J10, and a diagonal neighbour at B3.
  const rocks: Coord[] = [
    { r: 0, c: 0 },
    { r: 1, c: 0 },
    { r: 1, c: 1 },
    { r: 2, c: 2 },
    { r: 4, c: 5 },
    { r: 4, c: 6 },
    { r: 4, c: 7 },
    { r: 5, c: 6 },
    { r: 9, c: 9 },
  ]
  const html = decode(renderToStaticMarkup(createElement(RockLayer, { rocks })))
  const clusters = html.match(/<div class="rock-cluster"[^>]*>/g) ?? []

  it('draws one boulder per cluster over its bounding box; diagonal rocks stay apart', () => {
    expect(html).toContain('class="rock-layer" aria-hidden="true"')
    expect(clusters).toHaveLength(4)
    expect(clusters[0]).toContain('data-shape="l3"')
    expect(clusters[0]).toContain('data-cells="A1 A2 B2"')
    expect(clusters[0]).toContain('grid-row:1 / span 2;grid-column:1 / span 2')
    expect(clusters[1]).toContain('data-shape="single"')
    expect(clusters[1]).toContain('data-cells="C3"')
    expect(clusters[2]).toContain('data-shape="t4"')
    expect(clusters[2]).toContain('grid-row:5 / span 2;grid-column:6 / span 3')
    expect(clusters[3]).toContain('data-cells="J10"')
  })

  it('uses the art drawn for each layout', () => {
    const srcs = [...html.matchAll(/<img[^>]*src="([^"]+)"/g)].map((m) => m[1])
    expect(srcs).toEqual([ROCK_ART['#./##'], ROCK_ART['#'], ROCK_ART['###/.#.'], ROCK_ART['#']])
  })

  it('puts sand under every rock cell', () => {
    expect(html.match(/class="rock-bed"/g)).toHaveLength(rocks.length)
  })
})

describe('Grid with rocks', () => {
  const rocks = [
    { r: 0, c: 0 },
    { r: 0, c: 1 },
  ]
  const isRock = ({ r, c }: Coord) => rocks.some((p) => p.r === r && p.c === c)
  const html = decode(
    renderToStaticMarkup(
      createElement(Grid, {
        label: 'Test',
        cell: (coord) =>
          isRock(coord)
            ? { label: 'boulder', className: 'cell--rock', rock: true }
            : { label: 'sand' },
      }),
    ),
  )

  it('draws the rock layer from the cells marked as rock, before the cell buttons', () => {
    expect(html).toContain('data-shape="domino"')
    expect(html.indexOf('rock-layer')).toBeLessThan(html.indexOf('<button'))
    expect(html.match(/<button[^>]*aria-label="boulder"/g)).toHaveLength(2)
  })

  it('a rock cell is still its own button; the marker shows only after a shot', () => {
    expect(renderToStaticMarkup(createElement(RockMarker))).toBe('')
    const wasted = renderToStaticMarkup(createElement(RockMarker, { wasted: true }))
    expect(wasted).toContain('rock__burst')
    expect(wasted).toContain('rock__scorch')
    expect(wasted).toContain('rock__crack')
  })
})
