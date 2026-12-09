import type { Difficulty } from '../ai'

export type Settings = {
  musicVolume: number
  sfxVolume: number
  muted: boolean
  difficulty: Difficulty
  /** Shows the battle log column. Off by default; events still reach screen readers. */
  battleLog: boolean
}

export const SETTINGS_KEY = 'arrakis-battleship:settings'

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  musicVolume: 60,
  sfxVolume: 80,
  muted: false,
  difficulty: 'easy',
  battleLog: false,
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export function clampVolume(value: unknown, fallback: number): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback
  return Math.round(Math.min(100, Math.max(0, n)))
}

export function sanitizeSettings(raw: unknown): Settings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...DEFAULT_SETTINGS }
  const r = raw as Record<string, unknown>
  return {
    musicVolume: clampVolume(r.musicVolume, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: clampVolume(r.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    muted: typeof r.muted === 'boolean' ? r.muted : DEFAULT_SETTINGS.muted,
    difficulty:
      r.difficulty === 'easy' || r.difficulty === 'hard'
        ? r.difficulty
        : DEFAULT_SETTINGS.difficulty,
    battleLog: typeof r.battleLog === 'boolean' ? r.battleLog : DEFAULT_SETTINGS.battleLog,
  }
}

export function loadSettings(storage: StorageLike | undefined): Settings {
  try {
    const text = storage?.getItem(SETTINGS_KEY)
    if (!text) return { ...DEFAULT_SETTINGS }
    return sanitizeSettings(JSON.parse(text))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(storage: StorageLike | undefined, settings: Settings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)))
  } catch {
    // Storage can be full or blocked (private mode). Settings still work for this visit.
  }
}

export function browserStorage(): StorageLike | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined
  } catch {
    return undefined
  }
}
