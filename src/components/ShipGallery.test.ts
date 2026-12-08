import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { HitMarker } from './Grid'
import { ShipGallery } from './ShipGallery'

describe('ShipGallery', () => {
  it('draws hits on the art with the battle HitMarker, not a gallery-only dot', () => {
    const html = renderToStaticMarkup(createElement(ShipGallery))
    const marker = renderToStaticMarkup(createElement(HitMarker))
    expect(html).not.toContain('gallery__hit')
    // 2 factions x 3 hits on the damaged sandcrawler.
    expect(html.split(marker).length - 1).toBe(6)
  })
})
