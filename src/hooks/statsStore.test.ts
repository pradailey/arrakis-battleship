import { describe, expect, it } from 'vitest'
import type { StorageLike } from './settingsStore'
import {
  DEFAULT_FACTION_STATS,
  loadFactionStats,
  recordFactionResult,
  saveFactionStats,
  STATS_KEY,
} from './statsStore'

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

describe('statsStore', () => {
  it('returns zeroed stats when nothing is stored', () => {
    expect(loadFactionStats(memoryStorage())).toEqual(DEFAULT_FACTION_STATS)
    expect(loadFactionStats(undefined)).toEqual(DEFAULT_FACTION_STATS)
  })

  it('records wins, losses, and draws per faction independently', () => {
    const storage = memoryStorage()
    recordFactionResult(storage, 'fremen', 'player')
    recordFactionResult(storage, 'fremen', 'player')
    recordFactionResult(storage, 'fremen', 'ai')
    recordFactionResult(storage, 'harkonnen', 'ai')
    recordFactionResult(storage, 'harkonnen', 'draw')

    expect(loadFactionStats(storage)).toEqual({
      fremen: { wins: 2, losses: 1, draws: 0 },
      harkonnen: { wins: 0, losses: 1, draws: 1 },
    })
  })

  it.each([
    ['invalid JSON', '{oops'],
    ['null', 'null'],
    ['array', '[]'],
    ['wrong types', JSON.stringify({ fremen: { wins: 'two', losses: -5, draws: null } })],
  ])('recovers safely from corrupted storage (%s)', (_, value) => {
    expect(loadFactionStats(memoryStorage({ [STATS_KEY]: value }))).toEqual(DEFAULT_FACTION_STATS)
  })

  it('preserves valid fields while sanitizing corrupted ones', () => {
    const storage = memoryStorage({
      [STATS_KEY]: JSON.stringify({
        fremen: { wins: 3.8, losses: -1, draws: 1 },
        harkonnen: 'broken',
      }),
    })
    expect(loadFactionStats(storage)).toEqual({
      fremen: { wins: 3, losses: 0, draws: 1 },
      harkonnen: { wins: 0, losses: 0, draws: 0 },
    })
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
    expect(loadFactionStats(throwing)).toEqual(DEFAULT_FACTION_STATS)
    expect(() => saveFactionStats(throwing, DEFAULT_FACTION_STATS)).not.toThrow()
    expect(recordFactionResult(throwing, 'harkonnen', 'player')).toEqual({
      fremen: { wins: 0, losses: 0, draws: 0 },
      harkonnen: { wins: 1, losses: 0, draws: 0 },
    })
  })
})
