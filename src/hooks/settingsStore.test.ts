import { describe, expect, it } from 'vitest'
import type { StorageLike } from './settingsStore'
import { DEFAULT_SETTINGS, loadSettings, saveSettings, SETTINGS_KEY } from './settingsStore'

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

describe('settings', () => {
  it('round-trips through storage', () => {
    const storage = memoryStorage()
    const settings = { musicVolume: 12, sfxVolume: 0, muted: true, difficulty: 'hard' as const }
    saveSettings(storage, settings)
    expect(loadSettings(storage)).toEqual(settings)
  })

  it('returns defaults when nothing is stored', () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS)
    expect(loadSettings(undefined)).toEqual(DEFAULT_SETTINGS)
  })

  it('clamps volumes to 0-100 and rounds them', () => {
    const storage = memoryStorage({
      [SETTINGS_KEY]: JSON.stringify({ musicVolume: 250, sfxVolume: -4, muted: false }),
    })
    expect(loadSettings(storage)).toMatchObject({ musicVolume: 100, sfxVolume: 0 })
    saveSettings(storage, { ...DEFAULT_SETTINGS, musicVolume: 33.6 })
    expect(loadSettings(storage).musicVolume).toBe(34)
  })

  it.each([
    ['invalid JSON', '{not json'],
    ['null', 'null'],
    ['an array', '[1,2,3]'],
    ['a number', '42'],
    [
      'wrong types',
      JSON.stringify({
        musicVolume: 'loud',
        sfxVolume: null,
        muted: 'yes',
        difficulty: 'nightmare',
      }),
    ],
    ['NaN-ish values', JSON.stringify({ musicVolume: 'NaN', sfxVolume: {} })],
  ])('recovers from corrupted storage (%s)', (_, value) => {
    expect(loadSettings(memoryStorage({ [SETTINGS_KEY]: value }))).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps valid fields when only some are corrupted', () => {
    const storage = memoryStorage({
      [SETTINGS_KEY]: JSON.stringify({ musicVolume: 20, sfxVolume: 'x', difficulty: 'hard' }),
    })
    expect(loadSettings(storage)).toEqual({
      ...DEFAULT_SETTINGS,
      musicVolume: 20,
      difficulty: 'hard',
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
    expect(loadSettings(throwing)).toEqual(DEFAULT_SETTINGS)
    expect(() => saveSettings(throwing, DEFAULT_SETTINGS)).not.toThrow()
  })
})
