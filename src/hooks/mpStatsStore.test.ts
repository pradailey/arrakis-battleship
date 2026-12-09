import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MP_STATS,
  loadMultiplayerStats,
  MP_STATS_KEY,
  multiplayerAccuracy,
  recordMultiplayerResult,
  sanitizeMultiplayerStats,
} from './mpStatsStore'
import type { StorageLike } from './settingsStore'
import { STATS_KEY } from './statsStore'

function memoryStorage(): StorageLike {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v)
    },
  }
}

describe('mpStatsStore', () => {
  it('stores multiplayer stats under a separate key from single-player stats', () => {
    expect(MP_STATS_KEY).not.toBe(STATS_KEY)
  })

  it('tracks wins, losses, draws, shots, hits, and accuracy separately', () => {
    const storage = memoryStorage()
    expect(loadMultiplayerStats(storage)).toEqual(DEFAULT_MP_STATS)
    expect(multiplayerAccuracy(DEFAULT_MP_STATS)).toBe(0)

    const afterWin = recordMultiplayerResult(storage, 'player', 20, 10)
    expect(afterWin).toEqual({ wins: 1, losses: 0, draws: 0, shots: 20, hits: 10 })
    expect(multiplayerAccuracy(afterWin)).toBe(50)

    const afterLoss = recordMultiplayerResult(storage, 'ai', 10, 2)
    expect(afterLoss).toEqual({ wins: 1, losses: 1, draws: 0, shots: 30, hits: 12 })
    expect(multiplayerAccuracy(afterLoss)).toBe(40)
    expect(loadMultiplayerStats(storage)).toEqual(afterLoss)
  })

  it('sanitizes invalid or corrupt values safely', () => {
    expect(sanitizeMultiplayerStats({ wins: -5, losses: 'bad', shots: 10, hits: 99 })).toEqual({
      wins: 0,
      losses: 0,
      draws: 0,
      shots: 10,
      hits: 10,
    })
  })
})
