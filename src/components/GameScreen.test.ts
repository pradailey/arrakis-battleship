import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createRng, FLEET, randomFleet, rocksForSeed } from '../game'
import type { FactionId } from '../game/faction'
import { DEFAULT_SETTINGS } from '../hooks/settingsStore'
import { GameScreen } from './GameScreen'

const SEED = 7
const noop = () => {}

const render = (faction: FactionId) =>
  renderToStaticMarkup(
    createElement(GameScreen, {
      ships: randomFleet(createRng(1), FLEET, rocksForSeed(SEED)),
      seed: SEED,
      faction,
      difficulty: 'easy',
      settings: DEFAULT_SETTINGS,
      onSettings: noop,
      onPlayAgain: noop,
      onMenu: noop,
    }),
  )

describe('GameScreen layout markup', () => {
  it('puts the enemy board, weapon bar slot, your board and log in focus order', () => {
    const html = render('fremen')
    const order = [
      html.indexOf('aria-label="Enemy dunes"'),
      html.indexOf('data-slot="weapon-bar"'),
      html.indexOf('aria-label="Your dunes"'),
      html.indexOf('aria-label="Battle log"'),
    ]
    expect(order.every((i) => i > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('puts the weapon bar in its slot under your board', () => {
    const html = render('fremen')
    expect(html).toMatch(
      /<div class="weapon-bar-slot" data-slot="weapon-bar" data-aiming="(true|false)"><div class="weapon-bar[^"]*" role="toolbar" aria-label="Weapons"/,
    )
  })

  it.each([
    ['fremen', 'Maula Pistol', 'Thumper Strike'],
    ['harkonnen', 'Harkonnen Artillery', 'Lasgun Strike'],
  ] as const)(
    'arms %s with its own weapons, the special locked for 10 moves',
    (faction, normal, power) => {
      const html = render(faction)
      expect(html).toContain(normal)
      expect(html).toContain(power)
      expect(html).toContain('Available in 10 moves')
    },
  )

  it.each([
    ['fremen', 'Your fleet: Fremen', 'Enemy fleet: House Harkonnen'],
    ['harkonnen', 'Your fleet: House Harkonnen', 'Enemy fleet: Fremen'],
  ] as const)('labels both boards for %s', (faction, own, enemy) => {
    const html = render(faction)
    const enemyAt = html.indexOf('aria-label="Enemy dunes"')
    const ownAt = html.indexOf('aria-label="Your dunes"')
    expect(html.indexOf(enemy)).toBeGreaterThan(enemyAt)
    expect(html.indexOf(enemy)).toBeLessThan(ownAt)
    expect(html.indexOf(own)).toBeGreaterThan(ownAt)
  })

  it('keeps the HUD in the same frame as the boards, above them', () => {
    const html = render('fremen')
    const frame = html.indexOf('class="game__frame"')
    expect(frame).toBeGreaterThan(0)
    expect(html.indexOf('game__status')).toBeGreaterThan(frame)
    expect(html.indexOf('game__status')).toBeLessThan(html.indexOf('game__boards'))
  })

  it('announces only the turn in the status line, leaving shots to the battle log', () => {
    const html = render('fremen')
    expect(html).toMatch(/<strong role="status" aria-live="polite">Your turn\.<\/strong>/)
    expect(html).not.toMatch(/class="game__turn"[^>]*role="status"/)
  })
})
