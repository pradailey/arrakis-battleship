import type { Faction } from '../../components/ShipArt'
import fremenCarryall from './fremen-carryall.svg'
import fremenHarvester from './fremen-harvester.svg'
import fremenOrnithopter from './fremen-ornithopter.svg'
import fremenSandcrawler from './fremen-sandcrawler.svg'
import harkonnenCarryall from './harkonnen-carryall.svg'
import harkonnenHarvester from './harkonnen-harvester.svg'
import harkonnenOrnithopter from './harkonnen-ornithopter.svg'
import harkonnenSandcrawler from './harkonnen-sandcrawler.svg'

/** One design per ship size. Both Spice Harvesters in a fleet share the `harvester` design. */
export type ShipType = 'ornithopter' | 'harvester' | 'carryall' | 'sandcrawler'

export const SHIP_TYPES: readonly ShipType[] = [
  'ornithopter',
  'harvester',
  'carryall',
  'sandcrawler',
]

export const SHIP_TYPE_NAMES: Record<ShipType, string> = {
  ornithopter: 'Ornithopter',
  harvester: 'Spice Harvester',
  carryall: 'Carryall',
  sandcrawler: 'Sandcrawler',
}

/** Length in cells each design is drawn for (100 SVG units per cell, nose pointing right). */
export const DESIGN_LENGTH: Record<ShipType, number> = {
  ornithopter: 2,
  harvester: 3,
  carryall: 4,
  sandcrawler: 5,
}

export const FACTIONS: readonly Faction[] = ['fremen', 'harkonnen']

export const SHIP_ART: Record<Faction, Record<ShipType, string>> = {
  fremen: {
    ornithopter: fremenOrnithopter,
    harvester: fremenHarvester,
    carryall: fremenCarryall,
    sandcrawler: fremenSandcrawler,
  },
  harkonnen: {
    ornithopter: harkonnenOrnithopter,
    harvester: harkonnenHarvester,
    carryall: harkonnenCarryall,
    sandcrawler: harkonnenSandcrawler,
  },
}

/** Maps a fleet ship (for example `harvester-b`) to its art design, falling back to its size. */
export function shipTypeOf(ship: { readonly id: string; readonly size: number }): ShipType {
  const base = ship.id.replace(/-[a-z]$/, '')
  const byId = SHIP_TYPES.find((t) => t === base)
  if (byId) return byId
  return SHIP_TYPES.find((t) => DESIGN_LENGTH[t] === ship.size) ?? 'harvester'
}
