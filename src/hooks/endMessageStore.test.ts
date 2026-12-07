import { describe, expect, it } from 'vitest'
import { LAST_END_MESSAGE_KEY, loadLastEndHeadline, saveLastEndHeadline } from './endMessageStore'
import type { StorageLike } from './settingsStore'

const memoryStorage = (initial: Record<string, string> = {}): StorageLike => {
  const data = { ...initial }
  return {
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v
    },
  }
}

const throwing: StorageLike = {
  getItem: () => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('full')
  },
}

describe('endMessageStore', () => {
  it('round-trips the last headline', () => {
    const storage = memoryStorage()
    expect(loadLastEndHeadline(storage)).toBeNull()
    saveLastEndHeadline(storage, 'DUNES RECLAIMED')
    expect(loadLastEndHeadline(storage)).toBe('DUNES RECLAIMED')
  })

  it('ignores empty or oversized values and survives blocked storage', () => {
    expect(loadLastEndHeadline(memoryStorage({ [LAST_END_MESSAGE_KEY]: '' }))).toBeNull()
    expect(
      loadLastEndHeadline(memoryStorage({ [LAST_END_MESSAGE_KEY]: 'x'.repeat(500) })),
    ).toBeNull()
    expect(loadLastEndHeadline(undefined)).toBeNull()
    expect(loadLastEndHeadline(throwing)).toBeNull()
    expect(() => saveLastEndHeadline(throwing, 'A')).not.toThrow()
  })
})
