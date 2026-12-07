import type { StorageLike } from './settingsStore'

export const LAST_END_MESSAGE_KEY = 'arrakis-battleship:last-end-message'

/** Headline shown at the end of the last match, so the next one can avoid it. */
export function loadLastEndHeadline(storage: StorageLike | undefined): string | null {
  try {
    const raw = storage?.getItem(LAST_END_MESSAGE_KEY)
    return typeof raw === 'string' && raw.length > 0 && raw.length <= 200 ? raw : null
  } catch {
    return null
  }
}

export function saveLastEndHeadline(storage: StorageLike | undefined, headline: string): void {
  try {
    storage?.setItem(LAST_END_MESSAGE_KEY, headline)
  } catch {
    // Storage can be full or blocked (private mode). Repeats are then only avoided per visit.
  }
}
