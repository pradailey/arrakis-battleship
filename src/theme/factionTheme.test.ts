import { describe, expect, it } from 'vitest'
import { boardThemesFor, FACTION_THEMES, factionCssVars, getFactionTheme } from './factionTheme'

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
