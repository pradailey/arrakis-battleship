import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FLEET, type PlacedShip } from '../game'
import { PlacementScreen } from './PlacementScreen'

const noop = () => {}

const render = (initialShips: PlacedShip[]) =>
  renderToStaticMarkup(
    createElement(PlacementScreen, { rocks: [], initialShips, onBack: noop, onConfirm: noop }),
  )

const startButton = (html: string) => {
  const match = html.match(/<button[^>]*>Start Battle<\/button>/)
  expect(match).not.toBeNull()
  return match![0]
}

const fleet = (count: number): PlacedShip[] =>
  FLEET.slice(0, count).map((spec, r) => ({ ...spec, origin: { r, c: 0 }, orientation: 'h' }))

describe('Start Battle button', () => {
  it('is disabled and says how many ships remain when the fleet is incomplete', () => {
    const html = render(fleet(2))
    const button = startButton(html)
    expect(button).toContain('aria-disabled="true"')
    expect(html).toContain('3 ships left to place.')
    expect(html).toContain('data-remaining="3"')
  })

  it('says all five remain on an empty board', () => {
    expect(render([])).toContain('5 ships left to place.')
  })

  it('is enabled with a ready hint once all five ships are placed', () => {
    const html = render(fleet(5))
    const button = startButton(html)
    expect(button).toContain('aria-disabled="false"')
    expect(html).toContain('data-remaining="0"')
    expect(html).not.toContain('left to place')
  })

  it('is described by the hint so screen readers hear the remaining count', () => {
    const html = render(fleet(4))
    const describedBy = startButton(html).match(/aria-describedby="([^"]+)"/)?.[1]
    expect(describedBy).toBeTruthy()
    expect(html).toContain(`id="${describedBy}" class="dock__start-hint"`)
    expect(html).toContain('1 ship left to place.')
  })

  it('stays a real focusable button (not natively disabled) for keyboard users', () => {
    expect(startButton(render([]))).not.toMatch(/\sdisabled=""/)
  })
})
