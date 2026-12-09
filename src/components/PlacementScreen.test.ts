import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FLEET, type Orientation, type PlacedShip } from '../game'
import { createPlacementState, rotatePlacedShip, rotateSelected } from '../game/placement'
import { ControlsHint } from './ControlsHint'
import { PlacementGuide } from './PlacementGuide'
import { PlacementScreen, PlacementShipLayer } from './PlacementScreen'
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

describe('ControlsHint', () => {
  it('shows keyboard shortcuts as key caps on pointer devices', () => {
    const html = renderToStaticMarkup(createElement(ControlsHint, { isTouch: false }))
    expect(html).toContain('data-input-mode="pointer"')
    expect(html).toContain('<kbd class="keycap">R</kbd>')
    expect(html).toContain('<kbd class="keycap">Enter</kbd>')
    expect(html).toContain('Drag a ship onto the grid to place it.')
    expect(html).toContain('Drag a placed ship to move it.')
  })

  it('shows the touch wording on touch devices', () => {
    const html = renderToStaticMarkup(createElement(ControlsHint, { isTouch: true }))
    expect(html).toContain('data-input-mode="touch"')
    expect(html).toContain('Tap to select, drag to move, and tap again to rotate.')
    expect(html).not.toContain('<kbd')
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

describe('PlacementShipLayer selection outline & rotation regression (F24)', () => {
  it.each(FLEET)(
    'matches $name (size $size) footprint in both orientations after rotation',
    (spec) => {
      const initial: PlacedShip = { ...spec, origin: { r: 2, c: 3 }, orientation: 'h' }
      const startState = createPlacementState([], [initial])
      const selectedState = { ...startState, selectedId: spec.id, orientation: 'h' as Orientation }

      // Horizontal selection outline matches 1xN footprint
      const hHtml = renderToStaticMarkup(
        createElement(PlacementShipLayer, {
          ships: selectedState.ships,
          selectedId: selectedState.selectedId,
          dragShipId: null,
          previewCandidate: null,
          faction: 'fremen',
        }),
      )
      expect(hHtml).toContain(
        `class="placement__selection-outline" data-ship-id="${spec.id}" data-orientation="h"`,
      )
      expect(hHtml).toContain(`grid-column:4 / span ${spec.size};grid-row:3 / span 1`)

      // Rotate via rotateSelected (R key) -> vertical selection outline matches Nx1 footprint
      const rotated = rotateSelected(selectedState)
      expect(rotated.ok).toBe(true)
      if (!rotated.ok) return
      const vHtml = renderToStaticMarkup(
        createElement(PlacementShipLayer, {
          ships: rotated.state.ships,
          selectedId: rotated.state.selectedId,
          dragShipId: null,
          previewCandidate: null,
          faction: 'harkonnen',
        }),
      )
      expect(vHtml).toContain(
        `class="placement__selection-outline" data-ship-id="${spec.id}" data-orientation="v"`,
      )
      expect(vHtml).toContain(`grid-column:4 / span 1;grid-row:3 / span ${spec.size}`)
    },
  )

  it('matches clamped footprint near an edge and keeps original footprint when blocked by a rock', () => {
    // Near right edge: vertical Sandcrawler at J1-J5 clamps horizontally to F1-J1
    const edgeShip: PlacedShip = { ...FLEET[0]!, origin: { r: 0, c: 9 }, orientation: 'v' }
    const edgeRotated = rotatePlacedShip(createPlacementState([], [edgeShip]), edgeShip.id)
    expect(edgeRotated.ok).toBe(true)
    if (!edgeRotated.ok) return
    const edgeHtml = renderToStaticMarkup(
      createElement(PlacementShipLayer, {
        ships: edgeRotated.state.ships,
        selectedId: edgeRotated.state.selectedId,
        dragShipId: null,
        previewCandidate: null,
        faction: 'fremen',
      }),
    )
    expect(edgeHtml).toContain(
      'class="placement__selection-outline" data-ship-id="sandcrawler" data-orientation="h"',
    )
    expect(edgeHtml).toContain('grid-column:6 / span 5;grid-row:1 / span 1')

    // Blocked by rock at B1: vertical Ornithopter at A1-A2 stays vertical
    const rockShip: PlacedShip = { ...FLEET[4]!, origin: { r: 0, c: 0 }, orientation: 'v' }
    const blocked = rotatePlacedShip(
      createPlacementState([{ r: 0, c: 1 }], [rockShip]),
      rockShip.id,
    )
    expect(blocked.ok).toBe(false)
    const html = renderToStaticMarkup(
      createElement(PlacementShipLayer, {
        ships: [rockShip],
        selectedId: rockShip.id,
        dragShipId: null,
        previewCandidate: null,
        faction: 'fremen',
      }),
    )
    expect(html).toContain(
      'class="placement__selection-outline" data-ship-id="ornithopter" data-orientation="v"',
    )
    expect(html).toContain('grid-column:1 / span 1;grid-row:1 / span 2')
  })

  it('hides the static selection outline while dragging and keeps overlays outline-only in CSS', () => {
    const ship: PlacedShip = { ...FLEET[1]!, origin: { r: 1, c: 1 }, orientation: 'h' }
    const draggingHtml = renderToStaticMarkup(
      createElement(PlacementShipLayer, {
        ships: [ship],
        selectedId: ship.id,
        dragShipId: ship.id,
        previewCandidate: { ...ship, orientation: 'v' },
        faction: 'fremen',
      }),
    )
    expect(draggingHtml).not.toContain('placement__selection-outline')
    expect(draggingHtml).toContain('placement__ship--ghost')

    const css = readFileSync(new URL('./PlacementScreen.css', import.meta.url), 'utf8')
    // cell:focus-visible must NOT set z-index (which would lift the opaque cell above ship art)
    const focusRule = css.match(/\.placement__grid\s+\.cell:focus-visible\s*\{[^}]*\}/)?.[0] ?? ''
    expect(focusRule).not.toMatch(/z-index\s*:/)
    // Focus ring, selection outline, and preview overlays must be outline-only (transparent fill)
    expect(css).toMatch(/\.placement__selection-outline\s*\{[^}]*background:\s*transparent/)
    expect(css).toMatch(
      /\.placement__grid\s+\.cell:focus-visible::before\s*\{[^}]*background:\s*transparent/,
    )
    expect(css).toMatch(
      /\.placement__grid\s+\.cell--preview::after,[\s\S]*?background:\s*transparent/,
    )
  })
})
