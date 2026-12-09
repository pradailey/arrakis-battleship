import { accuracyPercent } from '../game'
import type { StorageLike } from './settingsStore'
import type { MatchWinner } from './statsStore'

export type MultiplayerStats = Readonly<{
  wins: number
  losses: number
  draws: number
  shots: number
  hits: number
}>

export const MP_STATS_KEY = 'dune-battleship:mp-stats'

export const DEFAULT_MP_STATS: MultiplayerStats = {
  wins: 0,
  losses: 0,
  draws: 0,
  shots: 0,
  hits: 0,
}

function sanitizeCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.floor(value)
}

export function sanitizeMultiplayerStats(raw: unknown): MultiplayerStats {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...DEFAULT_MP_STATS }
  }
  const r = raw as Record<string, unknown>
  const shots = sanitizeCount(r.shots)
  const hits = Math.min(shots, sanitizeCount(r.hits))
  return {
    wins: sanitizeCount(r.wins),
    losses: sanitizeCount(r.losses),
    draws: sanitizeCount(r.draws),
    shots,
    hits,
  }
}

export function loadMultiplayerStats(storage: StorageLike | undefined): MultiplayerStats {
  try {
    const text = storage?.getItem(MP_STATS_KEY)
    if (!text) return { ...DEFAULT_MP_STATS }
    return sanitizeMultiplayerStats(JSON.parse(text))
  } catch {
    return { ...DEFAULT_MP_STATS }
  }
}

export function saveMultiplayerStats(
  storage: StorageLike | undefined,
  stats: MultiplayerStats,
): void {
  try {
    storage?.setItem(MP_STATS_KEY, JSON.stringify(sanitizeMultiplayerStats(stats)))
  } catch {
    // Storage may be full or blocked; stats still work in memory.
  }
}

export function applyMultiplayerResult(
  stats: MultiplayerStats,
  winner: MatchWinner,
  shots: number,
  hits: number,
): MultiplayerStats {
  const safeShots = sanitizeCount(shots)
  const safeHits = Math.min(safeShots, sanitizeCount(hits))
  return {
    wins: stats.wins + (winner === 'player' ? 1 : 0),
    losses: stats.losses + (winner === 'ai' ? 1 : 0),
    draws: stats.draws + (winner === 'draw' ? 1 : 0),
    shots: stats.shots + safeShots,
    hits: stats.hits + safeHits,
  }
}

export function recordMultiplayerResult(
  storage: StorageLike | undefined,
  winner: MatchWinner,
  shots: number,
  hits: number,
): MultiplayerStats {
  const next = applyMultiplayerResult(loadMultiplayerStats(storage), winner, shots, hits)
  saveMultiplayerStats(storage, next)
  return next
}

export function multiplayerAccuracy(stats: MultiplayerStats): number {
  return accuracyPercent(stats.hits, stats.shots)
}
