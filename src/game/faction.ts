export type FactionId = 'fremen' | 'harkonnen'

export const FACTIONS: readonly FactionId[] = ['fremen', 'harkonnen'] as const
export const DEFAULT_FACTION: FactionId = 'fremen'

export type FactionInfo = {
  readonly id: FactionId
  readonly name: string
  readonly description: string
  readonly shipNote: string
}

export const FACTION_INFO: Readonly<Record<FactionId, FactionInfo>> = {
  fremen: {
    id: 'fremen',
    name: 'Fremen',
    description: 'Desert nomads who move unseen across the open dunes.',
    shipNote: 'Rounded, sun-worn craft built light and camouflaged for deep sand.',
  },
  harkonnen: {
    id: 'harkonnen',
    name: 'House Harkonnen',
    description: 'An iron-fisted industrial house seizing the spice fields by force.',
    shipNote: 'Angular, spiked gunmetal hulls plated in dark steel and dull red.',
  },
}

export type MatchFactions = {
  readonly player: FactionId
  readonly ai: FactionId
}

export type FleetLabels = {
  readonly player: string
  readonly ai: string
}

export type ReplayFactionsInput = {
  readonly factions?: {
    readonly player?: unknown
    readonly ai?: unknown
  } | null
  readonly playerFaction?: unknown
  readonly aiFaction?: unknown
}

export function isFactionId(value: unknown): value is FactionId {
  return value === 'fremen' || value === 'harkonnen'
}

export function sanitizeFaction(value: unknown): FactionId {
  return isFactionId(value) ? value : DEFAULT_FACTION
}

export function oppositeFaction(faction: FactionId): FactionId {
  return faction === 'fremen' ? 'harkonnen' : 'fremen'
}

export function matchFactions(player: FactionId): MatchFactions {
  const safePlayer = sanitizeFaction(player)
  return {
    player: safePlayer,
    ai: oppositeFaction(safePlayer),
  }
}

export function fleetLabels(player: FactionId): FleetLabels {
  const factions = matchFactions(player)
  return {
    player: `Your fleet: ${FACTION_INFO[factions.player].name}`,
    ai: `Enemy fleet: ${FACTION_INFO[factions.ai].name}`,
  }
}

/** Attaches validated player and bot factions to a replay record object. */
export function attachFactionsToReplay<T extends Record<string, unknown>>(
  replay: T,
  player: FactionId,
): T & { readonly factions: MatchFactions } {
  return {
    ...replay,
    factions: matchFactions(player),
  }
}

/**
 * Restores both player and bot factions from a saved replay record.
 * Falls back to Fremen for missing/corrupted data and always enforces that
 * the bot plays the opposite faction.
 */
export function restoreMatchFactions(
  record: ReplayFactionsInput | null | undefined,
): MatchFactions {
  if (!record || typeof record !== 'object') return matchFactions(DEFAULT_FACTION)
  const rawPlayer = record.factions?.player ?? record.playerFaction
  if (isFactionId(rawPlayer)) return matchFactions(rawPlayer)
  const rawAi = record.factions?.ai ?? record.aiFaction
  if (isFactionId(rawAi)) return matchFactions(oppositeFaction(rawAi))
  return matchFactions(DEFAULT_FACTION)
}
