import type { FactionId } from '../game/faction'
import { DEFAULT_FACTION, isFactionId, sanitizeFaction } from '../game/faction'
import type { StorageLike } from './settingsStore'

export const FACTION_KEY = 'arrakis-battleship:faction'

export function loadFaction(storage: StorageLike | undefined): FactionId {
  try {
    const raw = storage?.getItem(FACTION_KEY)
    if (!raw) return DEFAULT_FACTION
    if (isFactionId(raw)) return raw
    const parsed: unknown = JSON.parse(raw)
    if (isFactionId(parsed)) return parsed
    if (typeof parsed === 'object' && parsed !== null && 'faction' in parsed) {
      return sanitizeFaction((parsed as { faction: unknown }).faction)
    }
    return DEFAULT_FACTION
  } catch {
    return DEFAULT_FACTION
  }
}

export function saveFaction(storage: StorageLike | undefined, faction: FactionId): void {
  try {
    storage?.setItem(FACTION_KEY, sanitizeFaction(faction))
  } catch {
    // Storage may be unavailable (e.g. private browsing); selection still works in memory.
  }
}
