import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ShotQueueItem } from '../game/shotQueue'
import { REDUCED_SPECIAL_READY_MS, SPECIAL_READY_MS } from '../game/shotQueue'
import { SpecialReadyBanner } from './SpecialReadyBanner'

const notice = (
  power: 'thumper' | 'lasgun',
  charges: number,
  full = false,
  id = 7,
): ShotQueueItem => ({
  kind: 'special-ready',
  id,
  power,
  charges,
  full,
})

const render = (active: ShotQueueItem | null, reducedMotion = false) =>
  renderToStaticMarkup(createElement(SpecialReadyBanner, { active, reducedMotion }))

describe('SpecialReadyBanner', () => {
  it('renders SPECIAL WEAPON READY with the weapon name, charge count and ARIA live announcement', () => {
    const fremen = render(notice('thumper', 1, false))
    expect(fremen).toContain('data-testid="special-ready-banner"')
    expect(fremen).toContain('data-variant="ready"')
    expect(fremen).toContain('SPECIAL WEAPON READY')
    expect(fremen).toContain('Thumper Strike · 1/2 charges')
    expect(fremen).toContain(`--special-ready-ms:${SPECIAL_READY_MS}ms`)
    expect(fremen).toContain('role="status" aria-live="polite" aria-atomic="true"')
    expect(fremen).toContain('>Special weapon ready: Thumper Strike (1/2 charges).</p>')

    const harkonnen = render(notice('lasgun', 2, false))
    expect(harkonnen).toContain('SPECIAL WEAPON READY')
    expect(harkonnen).toContain('Lasgun Strike · 2/2 charges')
    expect(harkonnen).toContain('>Special weapon ready: Lasgun Strike (2/2 charges).</p>')
  })

  it('renders CHARGES FULL when already at the cap of 2', () => {
    const html = render(notice('thumper', 2, true))
    expect(html).toContain('special-ready-banner--full')
    expect(html).toContain('data-variant="full"')
    expect(html).toContain('CHARGES FULL')
    expect(html).not.toContain('SPECIAL WEAPON READY')
    expect(html).toContain('Thumper Strike · 2/2 charges')
    expect(html).toContain('>Thumper Strike charges full (2/2 charges).</p>')
  })

  it('uses the static fade class and shorter duration under reduced motion', () => {
    const html = render(notice('lasgun', 1, false), true)
    expect(html).toContain('special-ready-layer--reduced')
    expect(html).toContain('data-reduced-motion="true"')
    expect(html).toContain(`--special-ready-ms:${REDUCED_SPECIAL_READY_MS}ms`)
  })

  it('renders nothing visible when another queue item or nothing is active, keeping the live region mounted', () => {
    const worm: ShotQueueItem = {
      kind: 'worm-warning',
      id: 2,
      target: 'ai',
      line: [{ r: 0, c: 0 }],
    }
    for (const html of [render(null), render(worm)]) {
      expect(html).not.toContain('data-testid="special-ready-banner"')
      expect(html).toContain('role="status" aria-live="polite" aria-atomic="true"')
      expect(html).toContain('data-testid="special-ready-live"></p>')
    }
  })
})
