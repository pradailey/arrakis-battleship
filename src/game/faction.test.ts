import { describe, expect, it } from 'vitest'
import {
  attachFactionsToReplay,
  DEFAULT_FACTION,
  FACTION_INFO,
  FACTIONS,
  fleetLabels,
  isFactionId,
  matchFactions,
  oppositeFaction,
  restoreMatchFactions,
  sanitizeFaction,
} from './faction'

describe('faction logic', () => {
  it('always assigns the bot the opposite faction', () => {
    expect(oppositeFaction('fremen')).toBe('harkonnen')
    expect(oppositeFaction('harkonnen')).toBe('fremen')

    for (const player of FACTIONS) {
      const pair = matchFactions(player)
      expect(pair.player).toBe(player)
      expect(pair.ai).toBe(oppositeFaction(player))
      expect(pair.ai).not.toBe(pair.player)
    }
  })

  it('validates faction ids and falls back to Fremen for invalid inputs', () => {
    expect(isFactionId('fremen')).toBe(true)
    expect(isFactionId('harkonnen')).toBe(true)
    expect(isFactionId('atreides')).toBe(false)
    expect(isFactionId(null)).toBe(false)
    expect(isFactionId(42)).toBe(false)

    expect(sanitizeFaction('harkonnen')).toBe('harkonnen')
    expect(sanitizeFaction('corrupted')).toBe(DEFAULT_FACTION)
    expect(sanitizeFaction(undefined)).toBe(DEFAULT_FACTION)
  })

  it('builds fleet labels for both factions', () => {
    expect(fleetLabels('fremen')).toEqual({
      player: 'Your fleet: Fremen',
      ai: 'Enemy fleet: House Harkonnen',
    })
    expect(fleetLabels('harkonnen')).toEqual({
      player: 'Your fleet: House Harkonnen',
      ai: 'Enemy fleet: Fremen',
    })
  })

  it('provides original metadata for every faction without ship appearance notes', () => {
    for (const id of FACTIONS) {
      expect(FACTION_INFO[id].name.length).toBeGreaterThan(0)
      expect(FACTION_INFO[id].description.length).toBeGreaterThan(0)
      expect('shipNote' in FACTION_INFO[id]).toBe(false)
    }
  })

  it('attaches and restores both factions in replay data', () => {
    const fremenReplay = attachFactionsToReplay({ seed: 123, events: [] }, 'fremen')
    expect(restoreMatchFactions(fremenReplay)).toEqual({ player: 'fremen', ai: 'harkonnen' })

    const harkonnenReplay = attachFactionsToReplay({ seed: 456, events: [] }, 'harkonnen')
    expect(restoreMatchFactions(harkonnenReplay)).toEqual({ player: 'harkonnen', ai: 'fremen' })

    // Supports flat replay fields as well
    expect(restoreMatchFactions({ playerFaction: 'harkonnen', aiFaction: 'fremen' })).toEqual({
      player: 'harkonnen',
      ai: 'fremen',
    })

    // Enforces opposite bot faction even if saved ai field was tampered with
    expect(restoreMatchFactions({ factions: { player: 'harkonnen', ai: 'harkonnen' } })).toEqual({
      player: 'harkonnen',
      ai: 'fremen',
    })

    // Falls back safely on missing/corrupted replay data
    expect(restoreMatchFactions(null)).toEqual({ player: 'fremen', ai: 'harkonnen' })
    expect(restoreMatchFactions({ factions: { player: 'unknown' } })).toEqual({
      player: 'fremen',
      ai: 'harkonnen',
    })
  })
})
