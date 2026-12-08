import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { PlacedShip } from '../game'
import { HitMarker, MissMarker, SunkShipLayer } from './Grid'

const ship = (id: string, size: number, r: number, c: number, o: 'h' | 'v'): PlacedShip => ({
  id,
  name: id,
  size,
  origin: { r, c },
  orientation: o,
})

const render = (ships: PlacedShip[], faction: 'fremen' | 'harkonnen') =>
  renderToStaticMarkup(createElement(SunkShipLayer, { ships, faction }))

describe('SunkShipLayer', () => {
  it('draws each sunk ship over exactly its cells, in sunk state, for the given faction', () => {
    const html = render(
      [ship('carryall', 4, 2, 3, 'h'), ship('harvester-b', 3, 5, 9, 'v')],
      'harkonnen',
    )
    expect(html).toContain('class="sunk-layer" aria-hidden="true"')
    expect(html).toContain('data-ship-id="carryall"')
    expect(html).toContain('grid-row:3;grid-column:4 / span 4')
    expect(html).toContain('data-ship-id="harvester-b"')
    expect(html).toContain('grid-row:6 / span 3;grid-column:10')
    const arts = html.match(/<svg[^>]*>/g) ?? []
    expect(arts).toHaveLength(2)
    for (const svg of arts) {
      expect(svg).toContain('data-state="sunk"')
      expect(svg).toContain('data-faction="harkonnen"')
      expect(svg).toContain('aria-hidden="true"')
    }
    expect(arts[0]).toContain('data-ship="carryall"')
    expect(arts[1]).toContain('data-ship="harvester"')
    expect(arts[1]).toContain('data-orientation="v"')
  })

  it('uses the owning side faction and keeps the colour-free sand outline of the sunk state', () => {
    const html = render([ship('ornithopter', 2, 0, 0, 'h')], 'fremen')
    expect(html).toContain('data-faction="fremen"')
    expect(html).toContain('ship-art--sunk')
    expect(html).toContain('stroke-dasharray')
    expect(html).not.toContain('ship-art__damage')
  })

  it('renders an empty layer when nothing is sunk', () => {
    expect(render([], 'fremen')).toBe('<div class="sunk-layer" aria-hidden="true"></div>')
  })
})

describe('hit and miss markers', () => {
  const hit = renderToStaticMarkup(createElement(HitMarker))
  const miss = renderToStaticMarkup(createElement(MissMarker))

  it('draws a hit as a filled X and a miss as a hollow ring, so shape alone tells them apart', () => {
    expect(hit).toContain('class="marker marker--hit"')
    expect(hit).toContain('data-marker="hit"')
    expect(hit).toMatch(/<path d="M[^"]+z"/)
    expect(hit).not.toContain('<circle')

    expect(miss).toContain('class="marker marker--miss"')
    expect(miss).toContain('data-marker="miss"')
    expect(miss).toMatch(/<circle [^>]*r="4"/)
    expect(miss).not.toContain('<path')
  })

  it('hides both markers from assistive tech, since the cell label already says hit or miss', () => {
    expect(hit).toContain('aria-hidden="true"')
    expect(miss).toContain('aria-hidden="true"')
  })
})
