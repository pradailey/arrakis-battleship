import type { FactionId } from '../game/faction'
import { sanitizeFaction } from '../game/faction'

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

export const DRAW_END_MESSAGE: EndMessage = {
  headline: 'SWALLOWED BY SAND',
  subline: 'Both fleets vanished beneath the rising worm, leaving only shifting dunes.',
}

export function getEndMessagePool(faction: FactionId, outcome: MatchOutcome): EndMessagePool {
  return END_MESSAGES[sanitizeFaction(faction)][outcome]
}

export function pickEndMessage(
  faction: FactionId,
  outcome: MatchOutcome,
  rng: () => number = Math.random,
): EndMessage {
  const pool = getEndMessagePool(faction, outcome)
  const raw = rng()
  const safe = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0
  const index = Math.floor(safe * pool.length)
  return pool[index] ?? pool[0]
}
