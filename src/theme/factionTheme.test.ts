import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrastRatio, hueSaturation } from './contrast'
import {
  boardThemesFor,
  FACTION_THEMES,
  factionCssVars,
  getFactionTheme,
  HIT_MARKER,
  hitContrast,
  MIN_HIT_CONTRAST,
  missContrast,
} from './factionTheme'

const shipsDir = new URL('../assets/ships/', import.meta.url)
// Healthy hulls only: once a ship sinks its hit markers are removed, so wrecks never sit under one.
const artColours = (faction: string) =>
  readdirSync(shipsDir)
    .filter((f) => f.startsWith(`${faction}-`) && f.endsWith('.svg') && !f.endsWith('-wreck.svg'))
    .flatMap((f) => [...readFileSync(new URL(f, shipsDir), 'utf8').matchAll(/#[0-9a-f]{3,6}\b/gi)])
    .map((m) => m[0].toLowerCase())

describe('faction themes', () => {
  it('applies each faction theme to the right board', () => {
    const asFremen = boardThemesFor('fremen')
    expect(asFremen.own.id).toBe('fremen')
    expect(asFremen.enemy.id).toBe('harkonnen')
    expect(asFremen.own.shape).toBe('organic')
    expect(asFremen.enemy.shape).toBe('angular')

    const asHarkonnen = boardThemesFor('harkonnen')
    expect(asHarkonnen.own.id).toBe('harkonnen')
    expect(asHarkonnen.enemy.id).toBe('fremen')
    expect(asHarkonnen.own.shape).toBe('angular')
    expect(asHarkonnen.enemy.shape).toBe('organic')
  })

  it('defines distinct palettes and CSS variables for Fremen and Harkonnen', () => {
    const fremen = factionCssVars('fremen')
    const harkonnen = factionCssVars('harkonnen')

    expect(Object.keys(fremen).sort()).toEqual(Object.keys(harkonnen).sort())
    expect(fremen['--theme-accent']).not.toBe(harkonnen['--theme-accent'])
    expect(fremen['--theme-cell-mid']).not.toBe(harkonnen['--theme-cell-mid'])
    expect(fremen['--theme-cell-radius']).not.toBe(harkonnen['--theme-cell-radius'])
    expect(fremen['--theme-ship-bg']).not.toBe(harkonnen['--theme-ship-bg'])

    for (const theme of Object.values(FACTION_THEMES)) {
      for (const value of Object.values(theme.vars)) {
        expect(value.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it('returns the requested theme via getFactionTheme', () => {
    expect(getFactionTheme('fremen')).toBe(FACTION_THEMES.fremen)
    expect(getFactionTheme('harkonnen')).toBe(FACTION_THEMES.harkonnen)
  })
})

describe('hit and miss marker contrast', () => {
  const themes = Object.values(FACTION_THEMES)

  it('uses one hit style, a strong red, on both factions', () => {
    for (const theme of themes) {
      expect(theme.hit).toEqual(HIT_MARKER)
      expect(theme.vars['--theme-hit-fill']).toBe(HIT_MARKER.fill)
      expect(theme.vars['--theme-hit-outline']).toBe(HIT_MARKER.outline)
      expect(theme.vars['--theme-hit-glow']).toBe(HIT_MARKER.glow)
      expect(theme.vars['--theme-hit-scorch']).toBe(HIT_MARKER.scorch)
    }
    const { hue, saturation } = hueSaturation(HIT_MARKER.fill)
    expect(hue < 10 || hue > 350).toBe(true)
    expect(saturation).toBeGreaterThan(0.9)
  })

  it('lists every colour of each faction ship art among its contrast backdrops', () => {
    for (const theme of themes) {
      const colours = artColours(theme.id)
      expect(colours.length).toBeGreaterThan(0)
      for (const colour of colours) expect(theme.contrast.shipArt).toContain(colour)
    }
  })

  it('lists the sand cell colours the theme actually paints as backdrops', () => {
    for (const theme of themes) {
      expect(theme.contrast.sand).toEqual([
        theme.vars['--theme-cell-light'],
        theme.vars['--theme-cell-mid'],
        theme.vars['--theme-cell-dark'],
      ])
      expect(theme.vars['--theme-hit-bg']).toContain(HIT_MARKER.scorch)
    }
  })

  it.each(themes.map((t) => [t.id, t] as const))(
    'keeps the %s hit marker at 3:1 or more against all sand and ship art',
    (_id, theme) => {
      const report = hitContrast(theme)
      expect(report.min, `worst backdrop ${report.worst}`).toBeGreaterThanOrEqual(MIN_HIT_CONTRAST)
      expect(report.fillToOutline).toBeGreaterThanOrEqual(MIN_HIT_CONTRAST)
    },
  )

  it('keeps misses a muted, neutral ring that is still visible on its tile', () => {
    for (const theme of themes) {
      expect(hueSaturation(theme.miss.mark).saturation).toBeLessThan(0.35)
      expect(theme.vars['--theme-miss-mark']).toBe(theme.miss.mark)
      expect(missContrast(theme)).toBeGreaterThanOrEqual(1.8)
    }
  })

  it('keeps the primary button label at AA contrast on every gradient stop, default and themed (BUG-F20-6)', () => {
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
    const rule = /\.btn--primary \{([^}]*)\}/.exec(css)![1]!
    const label = /\scolor: (#[0-9a-f]{6})/i.exec(rule)![1]!
    const gradients = [
      /background: (linear-gradient\([^;]*\));/.exec(rule)![1]!,
      ...Object.values(FACTION_THEMES).map(
        (t) => factionCssVars(t.id)['--theme-btn-primary-bg'] ?? '',
      ),
    ]
    for (const gradient of gradients) {
      const stops = gradient.match(/#[0-9a-f]{6}/gi)!
      expect(stops.length).toBeGreaterThan(1)
      for (const stop of stops) expect(contrastRatio(label, stop), stop).toBeGreaterThanOrEqual(4.5)
    }
  })
})
