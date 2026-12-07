import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  DESIGN_LENGTH,
  FACTIONS,
  SHIP_ART,
  SHIP_TYPES,
  SHIP_TYPE_NAMES,
  shipTypeOf,
} from '../assets/ships'
import { FLEET, type Orientation } from '../game'
import { ShipArt, type ShipArtProps, type ShipArtState } from './ShipArt'
import { ShipGallery } from './ShipGallery'

const STATES: readonly ShipArtState[] = ['normal', 'damaged', 'sunk']
const ORIENTATIONS: readonly Orientation[] = ['h', 'v']
const ASSET_DIR = join(import.meta.dirname, '../assets/ships')

const render = (props: ShipArtProps) => renderToStaticMarkup(createElement(ShipArt, props))
const decode = (s: string) =>
  s
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
const attr = (html: string, name: string) => {
  const raw = html.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
  return raw === undefined ? undefined : decode(raw)
}
const frame = (html: string) => html.match(/<svg[^>]*><g([^>]*)>/)?.[1] ?? ''
const root = (html: string) => html.slice(0, html.indexOf('>'))

describe('ShipArt', () => {
  const variants = FLEET.flatMap((ship) =>
    FACTIONS.flatMap((faction) => STATES.map((state) => ({ ship, faction, state }))),
  )

  it('covers all 30 fleet x faction x state variants', () => {
    expect(variants).toHaveLength(30)
  })

  it.each(variants)(
    'renders $ship.id / $faction / $state with an ARIA label',
    ({ ship, faction, state }) => {
      for (const orientation of ORIENTATIONS) {
        const type = shipTypeOf(ship)
        const html = render({ type, length: ship.size, orientation, state, faction })
        const head = root(html)
        expect(attr(head, 'role')).toBe('img')
        expect(head).not.toContain('aria-hidden')
        const label = attr(head, 'aria-label') ?? ''
        expect(label).toContain(faction === 'fremen' ? 'Fremen' : 'Harkonnen')
        expect(label).toContain(SHIP_TYPE_NAMES[type])
        expect(label).toContain(`${ship.size} cells`)
        expect(label).toContain(orientation === 'h' ? 'horizontal' : 'vertical')
        expect(label).toContain(
          { normal: 'intact', damaged: 'damaged', sunk: 'lost to the desert' }[state],
        )
        expect(attr(html, 'href')).toBe(SHIP_ART[faction][type])
      }
    },
  )

  it('gives every type x faction x state a distinct label', () => {
    const labels = SHIP_TYPES.flatMap((type) =>
      FACTIONS.flatMap((faction) =>
        STATES.map((state) =>
          attr(
            render({ type, length: DESIGN_LENGTH[type], orientation: 'h', state, faction }),
            'aria-label',
          ),
        ),
      ),
    )
    expect(new Set(labels).size).toBe(SHIP_TYPES.length * FACTIONS.length * STATES.length)
  })

  it.each([1, 2, 3, 4, 5])('fits %i cells in both orientations', (length) => {
    const h = root(
      render({
        type: 'harvester',
        length,
        orientation: 'h',
        state: 'normal',
        faction: 'fremen',
        cellSize: 30,
      }),
    )
    expect(attr(h, 'viewBox')).toBe(`0 0 ${length * 100} 100`)
    expect(attr(h, 'width')).toBe(String(length * 30))
    expect(attr(h, 'height')).toBe('30')

    const v = root(
      render({
        type: 'harvester',
        length,
        orientation: 'v',
        state: 'normal',
        faction: 'fremen',
        cellSize: 30,
      }),
    )
    expect(attr(v, 'viewBox')).toBe(`0 0 100 ${length * 100}`)
    expect(attr(v, 'width')).toBe('30')
    expect(attr(v, 'height')).toBe(String(length * 30))
  })

  it.each([0, -3, 2.6, Number.NaN, Number.POSITIVE_INFINITY])(
    'falls back to a valid whole-cell frame for length %s',
    (length) => {
      const head = root(
        render({
          type: 'carryall',
          length,
          orientation: 'h',
          state: 'normal',
          faction: 'fremen',
          cellSize: 20,
        }),
      )
      const box = attr(head, 'viewBox') ?? ''
      expect(box).toMatch(/^0 0 \d+ 100$/)
      expect(head).not.toMatch(/NaN|Infinity/)
      const cells = Number(box.split(' ')[2]) / 100
      expect(cells).toBe(Number.isFinite(length) && length >= 1 ? Math.round(length) : 4)
    },
  )

  it('spans the gaps between grid cells', () => {
    const base = { type: 'sandcrawler', length: 5, state: 'normal', faction: 'harkonnen' } as const
    const h = root(render({ ...base, orientation: 'h', cellSize: 24, gap: 2 }))
    expect([attr(h, 'width'), attr(h, 'height')]).toEqual(['128', '24'])
    const v = root(render({ ...base, orientation: 'v', cellSize: 24, gap: 2 }))
    expect([attr(v, 'width'), attr(v, 'height')]).toEqual(['24', '128'])
  })

  it('keeps the aspect ratio when sized by its container', () => {
    const base = { type: 'carryall', length: 4, state: 'normal', faction: 'fremen' } as const
    expect(attr(render({ ...base, orientation: 'h' }), 'style')).toContain('aspect-ratio:400 / 100')
    expect(attr(render({ ...base, orientation: 'v' }), 'style')).toContain('aspect-ratio:100 / 400')
  })

  it('rotates the nose-right art a quarter turn for vertical ships', () => {
    const base = { type: 'ornithopter', length: 2, state: 'normal', faction: 'fremen' } as const
    expect(frame(render({ ...base, orientation: 'h' }))).not.toContain('transform')
    expect(frame(render({ ...base, orientation: 'v' }))).toContain('translate(100 0) rotate(90)')
  })

  it('marks damage and sinking with shapes, not only color', () => {
    const base = { type: 'carryall', length: 4, orientation: 'h', faction: 'harkonnen' } as const
    const normal = render({ ...base, state: 'normal' })
    const damaged = render({ ...base, state: 'damaged' })
    const sunk = render({ ...base, state: 'sunk' })
    expect(normal).not.toMatch(/ship-art__(crack|smoke|sand)/)
    expect(damaged).toContain('ship-art__crack')
    expect(damaged).toContain('ship-art__smoke')
    expect(damaged).not.toContain('ship-art__sand')
    expect(sunk).toContain('ship-art__sand')
    expect(sunk).not.toContain('ship-art__crack')
  })

  it('keeps the upper hull of a sunk ship clear of sand so its silhouette stays readable', () => {
    for (const type of SHIP_TYPES) {
      const html = render({
        type,
        length: DESIGN_LENGTH[type],
        orientation: 'h',
        state: 'sunk',
        faction: 'fremen',
      })
      const sand = html.slice(html.indexOf('ship-art__sand'))
      const starts = [...sand.matchAll(/<path d="M0 (\d+)/g)].map((m) => Number(m[1]))
      expect(starts.length).toBeGreaterThan(0)
      for (const y of starts) expect(y).toBeGreaterThanOrEqual(65)
    }
  })

  it.each(STATES)(
    'rims the %s hull with a light halo so dark hulls read on dark trays',
    (state) => {
      const html = render({
        type: 'ornithopter',
        length: 2,
        orientation: 'h',
        state,
        faction: 'harkonnen',
      })
      expect(attr(html.slice(html.indexOf('<image')), 'style')).toContain('drop-shadow')
    },
  )

  it('never captures pointer events, so hit markers and cells stay clickable above it', () => {
    expect(
      attr(
        render({
          type: 'harvester',
          length: 3,
          orientation: 'h',
          state: 'damaged',
          faction: 'fremen',
        }),
        'style',
      ),
    ).toContain('pointer-events:none')
  })

  it('can be decorative when a grid cell already carries the label', () => {
    const head = root(
      render({
        type: 'harvester',
        length: 3,
        orientation: 'h',
        state: 'sunk',
        faction: 'fremen',
        decorative: true,
      }),
    )
    expect(head).toContain('aria-hidden="true"')
    expect(head).not.toContain('role=')
    expect(head).not.toContain('aria-label')
  })

  it('takes the faction from props for either side', () => {
    for (const faction of FACTIONS) {
      const html = render({
        type: 'sandcrawler',
        length: 5,
        orientation: 'h',
        state: 'normal',
        faction,
      })
      expect(attr(html, 'data-faction')).toBe(faction)
      expect(attr(html, 'href')).toBe(SHIP_ART[faction].sandcrawler)
    }
    expect(SHIP_ART.fremen.sandcrawler).not.toBe(SHIP_ART.harkonnen.sandcrawler)
  })
})

describe('shipTypeOf', () => {
  it('maps every fleet ship to a design of its own length', () => {
    for (const ship of FLEET) expect(DESIGN_LENGTH[shipTypeOf(ship)]).toBe(ship.size)
  })

  it('gives both Spice Harvesters the same design', () => {
    const harvesters = FLEET.filter((s) => s.name === 'Spice Harvester')
    expect(harvesters).toHaveLength(2)
    expect(new Set(harvesters.map(shipTypeOf))).toEqual(new Set(['harvester']))
  })

  it('falls back to the size for unknown ids', () => {
    expect(shipTypeOf({ id: 'mystery', size: 4 })).toBe('carryall')
  })
})

describe('ship SVG assets', () => {
  const files = readdirSync(ASSET_DIR).filter((f) => f.endsWith('.svg'))

  it('has one design per ship size for each faction', () => {
    expect(files.sort()).toEqual(
      FACTIONS.flatMap((f) => SHIP_TYPES.map((t) => `${f}-${t}.svg`)).sort(),
    )
  })

  it.each(files)('%s is small, self-contained and drawn to its length', (file) => {
    const svg = readFileSync(join(ASSET_DIR, file), 'utf8')
    const [faction, type] = file.replace('.svg', '').split('-') as [
      string,
      keyof typeof DESIGN_LENGTH,
    ]
    expect(statSync(join(ASSET_DIR, file)).size).toBeLessThan(4096)
    expect(svg).toContain(`viewBox="0 0 ${DESIGN_LENGTH[type] * 100} 100"`)
    expect(svg).toContain(`class="emblem-${faction}"`)
    expect(svg).not.toMatch(/<script|<text|<image|href="http|@import/i)
  })
})

describe('ShipGallery', () => {
  it('shows all 30 variants in both orientations', () => {
    const html = renderToStaticMarkup(createElement(ShipGallery))
    const labels = [...html.matchAll(/role="img" aria-label="([^"]+)"/g)].map((m) => m[1])
    expect(labels).toHaveLength(60)
    for (const ship of FLEET)
      for (const faction of FACTIONS)
        for (const state of STATES)
          for (const orientation of ORIENTATIONS) {
            const expected = render({
              type: shipTypeOf(ship),
              length: ship.size,
              orientation,
              state,
              faction,
            })
            expect(labels).toContain(attr(expected, 'aria-label'))
          }
  })
})
