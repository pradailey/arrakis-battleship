import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ShotQueueItem } from '../game/shotQueue'
import { createSinkFlashQueue, enqueueSinkFlashes } from '../game/sinkFlash'
import { SinkFlash } from './SinkFlash'

const impact = (result: 'hit' | 'sunk'): ShotQueueItem => ({
  kind: 'shot',
  id: 3,
  by: 'player',
  target: 'ai',
  coord: { r: 0, c: 0 },
  result,
  impact: 'ship',
  phase: 'impact',
  sunk: result === 'sunk' ? [{ side: 'ai', id: 'sandcrawler', name: 'Sandcrawler' }] : [],
})

const render = (active: ShotQueueItem | null, side: 'ai' | 'player', reducedMotion = false) =>
  renderToStaticMarkup(createElement(SinkFlash, { active, side, reducedMotion }))

describe('SinkFlash', () => {
  it('flashes the ship name over the board it sank on, and announces it', () => {
    const html = render(impact('sunk'), 'ai')
    expect(html).toContain('class="sink-flash" data-side="ai"')
    expect(html).toMatch(
      /<p class="sink-flash__text" aria-hidden="true"[^>]*>SANDCRAWLER LOST TO THE DESERT<\/p>/,
    )
    expect(html).toContain('role="status" aria-live="polite"')
    expect(html).toContain('>Enemy Sandcrawler lost to the desert.</p>')
    expect(html.match(/LOST TO THE DESERT/g)).toHaveLength(1)
  })

  it('shows nothing on a plain hit, or on the other board', () => {
    for (const html of [
      render(impact('hit'), 'ai'),
      render(impact('sunk'), 'player'),
      render(null, 'ai'),
    ]) {
      expect(html).not.toContain('sink-flash__text')
      expect(html).not.toMatch(/lost to the desert/i)
      // The live region stays mounted (empty) so later announcements are read.
      expect(html).toContain('role="status"')
    }
  })

  it('uses the static fade under reduced motion', () => {
    const html = render(impact('sunk'), 'ai', true)
    expect(html).toContain('class="sink-flash sink-flash--reduced"')
    expect(html).toContain('animation-duration:800ms')
    expect(render(impact('sunk'), 'ai')).toContain('animation-duration:1000ms')
  })

  it('shows one queued flash at a time, and your own losses say so', () => {
    const initial = enqueueSinkFlashes(createSinkFlashQueue(), [
      {
        key: 'a',
        side: 'player',
        text: 'CARRYALL LOST TO THE DESERT',
        announcement: 'Your Carryall lost to the desert.',
      },
      {
        key: 'b',
        side: 'player',
        text: 'ORNITHOPTER LOST TO THE DESERT',
        announcement: 'Your Ornithopter lost to the desert.',
      },
    ])
    const html = renderToStaticMarkup(
      createElement(SinkFlash, { active: null, side: 'player', reducedMotion: false, initial }),
    )
    expect(html).toContain('CARRYALL LOST TO THE DESERT')
    expect(html).not.toContain('ORNITHOPTER')
    expect(html).toContain('>Your Carryall lost to the desert.</p>')
  })
})
