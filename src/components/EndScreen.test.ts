import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DRAW_END_MESSAGES, END_MESSAGES } from '../content/endMessages'
import type { MatchRecord, Winner } from '../game'
import type { FactionId } from '../game/faction'
import { oppositeFaction } from '../game/faction'
import { EndScreen } from './EndScreen'

const record = (player: FactionId): MatchRecord => ({
  version: 1,
  seed: 3,
  factions: { player, ai: oppositeFaction(player) },
  rocks: [{ r: 9, c: 9 }],
  fleets: {
    player: [
      { id: 'ornithopter', name: 'Ornithopter', size: 2, origin: { r: 0, c: 0 }, orientation: 'h' },
    ],
    ai: [
      { id: 'ornithopter', name: 'Ornithopter', size: 2, origin: { r: 4, c: 4 }, orientation: 'v' },
    ],
  },
  events: [
    { type: 'shot', round: 1, by: 'player', coord: { r: 4, c: 4 }, result: 'hit' },
    { type: 'shot', round: 1, by: 'ai', coord: { r: 0, c: 0 }, result: 'hit' },
    { type: 'shot', round: 2, by: 'player', coord: { r: 9, c: 9 }, result: 'rock' },
    { type: 'shot', round: 2, by: 'ai', coord: { r: 0, c: 1 }, result: 'sunk' },
  ],
})

const render = (winner: Winner, faction: FactionId = 'fremen') =>
  renderToStaticMarkup(
    createElement(EndScreen, {
      winner,
      record: record(faction),
      finalLine: 'Defeat. Your fleet is lost to the desert.',
      onPlayAgain: () => {},
      onMenu: () => {},
    }),
  )

const headlineOf = (html: string) =>
  /class="carved endscreen__headline"[^>]*><span class="carved__line">([^<]+)</
    .exec(html)?.[1]
    ?.replace(/&#x27;/g, "'")

describe('EndScreen', () => {
  it('shows a headline from the pool for the faction and result', () => {
    for (const faction of ['fremen', 'harkonnen'] as const) {
      const win = render('player', faction)
      const lose = render('ai', faction)
      expect(END_MESSAGES[faction].win.map((m) => m.headline)).toContain(headlineOf(win))
      expect(END_MESSAGES[faction].lose.map((m) => m.headline)).toContain(headlineOf(lose))
    }
    expect(DRAW_END_MESSAGES.map((m) => m.headline)).toContain(headlineOf(render('draw')))
  })

  it('uses the shared carved-stone style for the headline and makes it focusable', () => {
    const html = render('player')
    expect(html).toMatch(/<h2[^>]*class="carved endscreen__headline"[^>]*tabindex="-1"/)
  })

  it('is a labelled modal dialog with a live region for the result', () => {
    const html = render('player')
    const headlineId = /<h2 [^>]*id="([^"]+)"/.exec(html)?.[1]
    expect(headlineId).toBeTruthy()
    expect(html).toContain(`role="dialog" aria-modal="true" aria-labelledby="${headlineId}"`)
    expect(html).toMatch(/role="status" aria-live="assertive" aria-atomic="true"/)
  })

  it('shows a sunrise for a win and a sandworm over shifting sand for a loss or draw', () => {
    const win = render('player')
    expect(win).toContain('endscene--sunrise')
    expect(win).toContain('endscene__sun')
    expect(win).not.toContain('endscene__worm')
    for (const winner of ['ai', 'draw'] as const) {
      const html = render(winner)
      expect(html).toContain('endscene--worm')
      expect(html).toContain('endscene__worm')
      expect(html).toContain('endscene__sand')
      expect(html).not.toContain('endscene__sun')
    }
    for (const winner of ['player', 'ai', 'draw'] as const) {
      expect(render(winner).match(/endscene__drift /g)).toHaveLength(2)
    }
  })

  it('shows shots, accuracy with rock shots as misses, ships lost and turns', () => {
    const html = render('ai')
    const stat = (name: string) =>
      new RegExp(`<dt>${name}</dt><dd>([^<]+)(?:<small>([^<]+)</small>)?</dd>`).exec(html)
    expect(stat('Shots')?.[1]).toBe('2')
    expect(stat('Accuracy')?.[1]).toBe('50%')
    expect(stat('Ships lost')?.slice(1, 3)).toEqual(['1', ' of 1'])
    expect(stat('Turns')?.[1]).toBe('2')
  })

  it('offers Play again and Main menu buttons and names the result', () => {
    const html = render('ai')
    expect(html).toMatch(/<button[^>]*>Play again<\/button>/)
    expect(html).toMatch(/<button[^>]*>Main menu<\/button>/)
    expect(html).toContain('data-result="lose"')
    expect(html).toContain('>Defeat<')
    expect(render('player')).toContain('>Victory<')
    expect(render('draw')).toContain('>Draw<')
  })
})
