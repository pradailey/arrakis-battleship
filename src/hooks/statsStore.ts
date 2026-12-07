import type { FactionId } from '../game/faction'
import { sanitizeFaction } from '../game/faction'
import type { StorageLike } from './settingsStore'

export type FactionRecord = Readonly<{
  wins: number
  losses: number
  draws: number
}>

export type FactionStats = Readonly<Record<FactionId, FactionRecord>>

export type MatchWinner = 'player' | 'ai' | 'draw'

export const STATS_KEY = 'arrakis-battleship:stats'

const EMPTY_RECORD: FactionRecord = { wins: 0, losses: 0, draws: 0 }

export const DEFAULT_FACTION_STATS: FactionStats = {
  fremen: { ...EMPTY_RECORD },
  harkonnen: { ...EMPTY_RECORD },
}

function sanitizeCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.floor(value)
}

function sanitizeRecord(raw: unknown): FactionRecord {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...EMPTY_RECORD }
  const r = raw as Record<string, unknown>
  return {
    wins: sanitizeCount(r.wins),
    losses: sanitizeCount(r.losses),
    draws: sanitizeCount(r.draws),
  }
}

export function sanitizeFactionStats(raw: unknown): FactionStats {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      fremen: { ...EMPTY_RECORD },
      harkonnen: { ...EMPTY_RECORD },
    }
  }
  const r = raw as Record<string, unknown>
  return {
    fremen: sanitizeRecord(r.fremen),
    harkonnen: sanitizeRecord(r.harkonnen),
  }
}

export function loadFactionStats(storage: StorageLike | undefined): FactionStats {
  try {
    const text = storage?.getItem(STATS_KEY)
    if (!text) return sanitizeFactionStats(null)
    return sanitizeFactionStats(JSON.parse(text))
  } catch {
    return sanitizeFactionStats(null)
  }
}

export function saveFactionStats(storage: StorageLike | undefined, stats: FactionStats): void {
  try {
    storage?.setItem(STATS_KEY, JSON.stringify(sanitizeFactionStats(stats)))
  } catch {
    // Storage may be full or blocked; stats still work in memory.
  }
}

export function applyMatchResult(
  stats: FactionStats,
  faction: FactionId,
  winner: MatchWinner,
): FactionStats {
  const id = sanitizeFaction(faction)
  const prev = stats[id]
  const nextRecord: FactionRecord = {
    wins: prev.wins + (winner === 'player' ? 1 : 0),
    losses: prev.losses + (winner === 'ai' ? 1 : 0),
    draws: prev.draws + (winner === 'draw' ? 1 : 0),
  }
  return {
    ...stats,
    [id]: nextRecord,
  }
}

export function recordFactionResult(
  storage: StorageLike | undefined,
  faction: FactionId,
  winner: MatchWinner,
): FactionStats {
  const next = applyMatchResult(loadFactionStats(storage), faction, winner)
  saveFactionStats(storage, next)
  return next
}
