import type { FactionId } from '../game/faction'
import { sanitizeFaction } from '../game/faction'
import type { GameOverReason } from '../shared/protocol'

export type MatchOutcome = 'win' | 'lose'

export type EndMessage = Readonly<{
  headline: string
  subline: string
}>

export type EndMessagePool = readonly [EndMessage, ...EndMessage[]]

export const END_MESSAGES: Readonly<
  Record<FactionId, Readonly<Record<MatchOutcome, EndMessagePool>>>
> = {
  fremen: {
    win: [
      {
        headline: 'DUNES RECLAIMED',
        subline:
          'The desert people hold the open erg, and the iron harvesters lie buried under drifting sand.',
      },
      {
        headline: 'FREE HORIZON',
        subline:
          'No off-world crawler crosses the basin tonight; the wind erases every trace of the oppressors.',
      },
      {
        headline: 'SONG OF THE ERG',
        subline:
          'From deep rock shelters to the high ridges, the dunes answer only to those who walk them.',
      },
      {
        headline: 'BURIED IN AMBER',
        subline:
          'The invaders’ hulls sink beneath the golden dust while the desert tribes stand unbroken.',
      },
      {
        headline: 'DAWN OVER THE SIETCH',
        subline:
          'The spice fields breathe free again, and the raiders’ fleet is nothing but rust and ash.',
      },
    ],
    lose: [
      {
        headline: 'SILENT SIETCH',
        subline:
          'House Harkonnen claims the basin, and the spice streams north to fill the Baron’s vaults.',
      },
      {
        headline: 'IRON OVER SAND',
        subline:
          'Dark crawlers grind across the broken ridges while the desert shelters seal their doors.',
      },
      {
        headline: 'TAKEN BY FORCE',
        subline:
          'The oppressors’ banners rise over the dunes, and the harvest rolls on without mercy.',
      },
      {
        headline: 'ASH ON THE WIND',
        subline:
          'Your desert craft are gone; House Harkonnen locks its grip on Arrakis and its spice.',
      },
      {
        headline: 'THE BASIN FALLS',
        subline:
          'Night settles over quiet caves as heavy freighters lift another tribute to the Baron.',
      },
    ],
  },
  harkonnen: {
    win: [
      {
        headline: 'DESERT CRUSHED',
        subline:
          'Resistance across the basin is extinguished, and every ton of spice belongs to the House.',
      },
      {
        headline: 'ABSOLUTE HARVEST',
        subline:
          'The dunes are pacified under gunmetal hulls, and the ledgers of House Harkonnen grow fat.',
      },
      {
        headline: 'ORDER BY IRON',
        subline:
          'Every rebel craft has been reduced to scrap; the spice fields answer to a single banner.',
      },
      {
        headline: 'COLD DOMINION',
        subline:
          'No tribe remains to disrupt the crawlers; the sands yield their wealth on schedule.',
      },
      {
        headline: 'THE HOUSE PREVAILS',
        subline:
          'Smoldering wreckage marks the end of the desert uprising, and full production resumes.',
      },
    ],
    lose: [
      {
        headline: 'GRIP BROKEN',
        subline:
          'The desert people rise from the dust, and House Harkonnen’s hold on the sand shatters.',
      },
      {
        headline: 'FLEET IN RUINS',
        subline:
          'Your armored crawlers burn across the flats while the nomads vanish back into the dunes.',
      },
      {
        headline: 'DRIVEN FROM THE ERG',
        subline:
          'Outmaneuvered in the open waste, the House retreats with empty holds and scorched steel.',
      },
      {
        headline: 'HUMBLED BY SAND',
        subline:
          'Heavy armor meant nothing against desert raiders; the spice fields slip from your grasp.',
      },
      {
        headline: 'THE DUNES RESIST',
        subline:
          'Wrecked hulls line the ridge as the desert people reclaim the horizon from the House.',
      },
    ],
  },
}

export type EndResult = MatchOutcome | 'draw'

/** Pools keyed by faction and result. Partial so callers and tests can pass incomplete data. */
export type EndMessagePools = Readonly<
  Partial<Record<FactionId, Readonly<Partial<Record<MatchOutcome, readonly EndMessage[]>>>>>
>

export const DRAW_END_MESSAGE: EndMessage = {
  headline: 'SWALLOWED BY SAND',
  subline: 'Both fleets vanished beneath the rising worm, leaving only shifting dunes.',
}

/** A draw only happens when the worm sinks both last ships, so it has one shared pool. */
export const DRAW_END_MESSAGES: EndMessagePool = [
  DRAW_END_MESSAGE,
  {
    headline: 'THE DESERT TAKES ALL',
    subline: 'No banner flies over the basin tonight; the worm claimed both fleets in one pass.',
  },
  {
    headline: 'NO VICTOR BUT THE WORM',
    subline: 'Steel and sail alike sank into the deep sand, and the wind smoothed the scars away.',
  },
  {
    headline: 'EMPTY HORIZON',
    subline: 'Both commanders watched their last craft vanish beneath the same churning dune.',
  },
]

/** Used when a faction or result has no pool, or its pool is empty. */
export const DEFAULT_END_MESSAGES: Readonly<Record<EndResult, EndMessagePool>> = {
  win: [
    {
      headline: 'VICTORY ON THE DUNES',
      subline: 'The enemy fleet lies broken beneath the sand, and the spice fields are yours.',
    },
    {
      headline: 'THE SANDS ARE YOURS',
      subline: 'Every hostile craft has gone quiet; only your fleet still crosses the open erg.',
    },
  ],
  lose: [
    {
      headline: 'LOST TO THE DESERT',
      subline: 'Your last craft sinks into the dunes, and the enemy holds the basin.',
    },
    {
      headline: 'THE DUNES FALL SILENT',
      subline: 'Your fleet is gone, and the wind is already burying the wreckage.',
    },
  ],
  draw: DRAW_END_MESSAGES,
}

function poolFor(
  pools: EndMessagePools,
  faction: FactionId,
  outcome: EndResult,
): readonly EndMessage[] {
  if (outcome === 'draw') return DRAW_END_MESSAGES
  const pool = pools[sanitizeFaction(faction)]?.[outcome]
  return pool && pool.length > 0 ? pool : DEFAULT_END_MESSAGES[outcome]
}

export function getEndMessagePool(faction: FactionId, outcome: MatchOutcome): EndMessagePool {
  return END_MESSAGES[sanitizeFaction(faction)][outcome]
}

export type PickEndMessageOptions = {
  /** Headline shown at the end of the previous match. It is never picked twice in a row. */
  previous?: string | null
  /** Overrides the built-in pools (tests). Missing or empty pools fall back to the defaults. */
  pools?: EndMessagePools
}

/**
 * Picks a random end message for the faction and result, never repeating `previous` while
 * the pool has another option. A missing or empty pool falls back to `DEFAULT_END_MESSAGES`.
 */
export function pickEndMessage(
  faction: FactionId,
  outcome: EndResult,
  rng: () => number = Math.random,
  { previous = null, pools = END_MESSAGES }: PickEndMessageOptions = {},
): EndMessage {
  const pool = poolFor(pools, faction, outcome)
  const fresh = pool.filter((m) => m.headline !== previous)
  const choices = fresh.length > 0 ? fresh : pool
  const raw = rng()
  const safe = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0
  const index = Math.floor(safe * choices.length)
  return choices[index] ?? choices[0] ?? DRAW_END_MESSAGE
}

/** Multiplayer endings that did not come from sinking a fleet, named from the local player's side. */
export type MpEnding = 'opponent-forfeited' | 'opponent-left' | 'you-forfeited'

export type MpEndMessage = EndMessage & Readonly<{ ending: MpEnding }>

const MP_END_MESSAGES: Readonly<
  Record<Exclude<GameOverReason, 'fleet-sunk'>, Partial<Record<MatchOutcome, MpEndMessage>>>
> = {
  'forfeit-inactivity': {
    win: {
      ending: 'opponent-forfeited',
      headline: 'OPPONENT FORFEITED',
      subline: 'Your opponent let three turns in a row run out, so the battle is yours.',
    },
    lose: {
      ending: 'you-forfeited',
      headline: 'YOU FORFEITED',
      subline: 'Your turn clock ran out three times in a row, so the battle goes to your opponent.',
    },
  },
  'forfeit-disconnect': {
    win: {
      ending: 'opponent-forfeited',
      headline: 'OPPONENT FORFEITED',
      subline:
        'Your opponent lost their connection and did not return in time, so the battle is yours.',
    },
    lose: {
      ending: 'you-forfeited',
      headline: 'YOU FORFEITED',
      subline: 'You were disconnected for too long, so the battle goes to your opponent.',
    },
  },
  'opponent-left': {
    win: {
      ending: 'opponent-left',
      headline: 'OPPONENT LEFT',
      subline: 'Your opponent walked away from the battle, so the victory is yours.',
    },
  },
}

/**
 * The fixed message for a multiplayer match that ended by forfeit or by the opponent leaving, or
 * null when the regular faction win/lose/draw pools apply (fleet sunk, single-player, draws).
 */
export function mpEndMessage(
  reason: GameOverReason | null | undefined,
  outcome: EndResult,
): MpEndMessage | null {
  if (!reason || reason === 'fleet-sunk' || outcome === 'draw') return null
  return MP_END_MESSAGES[reason][outcome] ?? null
}
