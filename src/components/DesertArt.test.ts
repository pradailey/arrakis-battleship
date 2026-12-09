import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DistantOrnithopter, DistantTroops } from './DesertArt'

describe('DistantOrnithopter', () => {
  const html = renderToStaticMarkup(createElement(DistantOrnithopter))

  it('uses a compact viewBox rather than an elongated silhouette', () => {
    const match = html.match(/viewBox="0 0 (\d+) (\d+)"/)
    expect(match).not.toBeNull()
    const width = Number(match![1])
    const height = Number(match![2])
    expect(width / height).toBeLessThan(2)
    expect(html).toContain('data-figure="ornithopter"')
  })

  it('draws 4 or more paired translucent veined dragonfly wings folded at rest', () => {
    const wings = html.match(/data-part="wing"/g) ?? []
    const nearWings = html.match(/data-side="near"/g) ?? []
    const farWings = html.match(/data-side="far"/g) ?? []
    expect(wings.length).toBeGreaterThanOrEqual(4)
    expect(nearWings.length).toBeGreaterThanOrEqual(2)
    expect(farWings.length).toBe(nearWings.length)
    expect(html).toContain('fill="url(#thopter-wing)"')
    expect(html).toMatch(/stop-opacity="0\.[1-5]/)
  })

  it('includes glazed canopy, fuselage, engine pod, landing gear, sand dusting and shadow', () => {
    for (const part of ['fuselage', 'canopy', 'engine-pod', 'landing-gear', 'dust', 'shadow']) {
      expect(html).toContain(`data-part="${part}"`)
    }
  })
})

describe('DistantTroops', () => {
  it('keeps the three distant sentries unchanged', () => {
    const html = renderToStaticMarkup(createElement(DistantTroops))
    expect(html).toContain('data-figure="troops"')
    expect(html.match(/data-pose="/g)).toHaveLength(3)
  })
})
