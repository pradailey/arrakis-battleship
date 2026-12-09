import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FLEET, type PlacedShip } from '../game'
import { PlacementGuide } from './PlacementGuide'
import { PlacementScreen } from './PlacementScreen'
import { ShipTray } from './ShipTray'

const noop = () => {}

describe('PlacementScreen markup', () => {
  it('has no orientation toggle button or Turn/Horizontal/Vertical label', () => {
    const html = renderToStaticMarkup(
      createElement(PlacementScreen, {
        rocks: [],
        faction: 'fremen',
        onBack: noop,
        onConfirm: noop,
      }),
    )
    expect(html).not.toMatch(/Turn:/i)
    expect(html).not.toMatch(/\bHorizontal\b/i)
    expect(html).not.toMatch(/\bVertical\b/i)
  })

  it('renders faction ShipArt in both the tray and placed ships on the grid', () => {
    const placed: PlacedShip[] = [
      { ...FLEET[0]!, origin: { r: 0, c: 0 }, orientation: 'h' },
      { ...FLEET[2]!, origin: { r: 3, c: 2 }, orientation: 'v' },
    ]
    const html = renderToStaticMarkup(
      createElement(PlacementScreen, {
        rocks: [{ r: 9, c: 9 }],
        faction: 'harkonnen',
        initialShips: placed,
        onBack: noop,
        onConfirm: noop,
      }),
    )
    expect(html).toContain('data-faction="harkonnen"')
    expect(html).toContain('data-ship="sandcrawler"')
    expect(html).toContain('data-ship="harvester"')
    expect(html).toContain('placement__ship-layer')
    expect(html).toContain('aria-label="Placement guide"')
  })

  it('keeps only the top placement guide and omits the bottom-right controls box', () => {
    const html = renderToStaticMarkup(
      createElement(PlacementScreen, {
        rocks: [],
        faction: 'fremen',
        onBack: noop,
        onConfirm: noop,
      }),
    )
    expect(html).toContain('aria-label="Placement guide"')
    expect(html).not.toContain('controls-hint')
    expect(html).not.toContain('aria-label="Placement controls"')
  })
})

describe('ShipTray', () => {
  it('lists all five ships with icons, lengths, selected state, and placed checkmarks', () => {
    const placed: PlacedShip[] = [{ ...FLEET[0]!, origin: { r: 0, c: 0 }, orientation: 'h' }]
    const html = renderToStaticMarkup(
      createElement(ShipTray, {
        ships: placed,
        selectedId: FLEET[1]!.id,
        faction: 'fremen',
        onSelect: noop,
      }),
    )
    for (const spec of FLEET) {
      expect(html).toContain(spec.name)
      expect(html).toContain(`data-ship-id="${spec.id}"`)
    }
    expect(html).toContain('data-ship-id="carryall" data-placed="false"')
    expect(html).toContain('aria-pressed="true"')
    const checks = html.match(/class="dock__check"/g) ?? []
    expect(checks).toHaveLength(1)
  })
})

describe('PlacementGuide', () => {
  it('renders the four numbered steps when open and nothing when dismissed', () => {
    const openHtml = renderToStaticMarkup(
      createElement(PlacementGuide, { open: true, onDismiss: noop }),
    )
    expect(openHtml).toContain('Select a ship.')
    expect(openHtml).toContain('Drag it onto the grid.')
    expect(openHtml).toContain('to rotate.')
    expect(openHtml).toContain('Press Start Battle when all ships are placed.')

    const closedHtml = renderToStaticMarkup(
      createElement(PlacementGuide, { open: false, onDismiss: noop }),
    )
    expect(closedHtml).toBe('')
  })
})
