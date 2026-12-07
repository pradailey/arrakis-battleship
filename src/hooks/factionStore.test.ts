import { describe, expect, it } from 'vitest'
import { DEFAULT_FACTION } from '../game/faction'
import { FACTION_KEY, loadFaction, saveFaction } from './factionStore'
import type { StorageLike } from './settingsStore'

const memoryStorage = (
  initial: Record<string, string> = {},
): StorageLike & { data: Record<string, string> } => {
  const data = { ...initial }
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v
    },
  }
}

describe('factionStore', () => {
  it('round-trips the saved faction through storage', () => {
    const storage = memoryStorage()
    saveFaction(storage, 'harkonnen')
    expect(loadFaction(storage)).toBe('harkonnen')

    saveFaction(storage, 'fremen')
    expect(loadFaction(storage)).toBe('fremen')
  })

  it('defaults to fremen when nothing is stored', () => {
    expect(loadFaction(memoryStorage())).toBe(DEFAULT_FACTION)
    expect(loadFaction(undefined)).toBe(DEFAULT_FACTION)
  })

  it('accepts JSON-stringified faction values', () => {
    expect(loadFaction(memoryStorage({ [FACTION_KEY]: JSON.stringify('harkonnen') }))).toBe(
      'harkonnen',
    )
    expect(
      loadFaction(memoryStorage({ [FACTION_KEY]: JSON.stringify({ faction: 'harkonnen' }) })),
    ).toBe('harkonnen')
  })

  it.each([
    ['invalid JSON', '{broken'],
    ['unknown faction', 'atreides'],
    ['empty string', ''],
    ['null', 'null'],
    ['number', '42'],
    ['array', '["harkonnen"]'],
    ['wrong object field', JSON.stringify({ faction: 'guild' })],
  ])('falls back to fremen on corrupted storage (%s)', (_, value) => {
    expect(loadFaction(memoryStorage({ [FACTION_KEY]: value }))).toBe(DEFAULT_FACTION)
  })

  it('survives storage that throws', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(loadFaction(throwing)).toBe(DEFAULT_FACTION)
    expect(() => saveFaction(throwing, 'harkonnen')).not.toThrow()
  })
})
