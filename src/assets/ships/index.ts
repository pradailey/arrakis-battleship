import type { Faction } from '../../components/ShipArt'
import fremenCarryall from './fremen-carryall.svg'
import fremenHarvester from './fremen-harvester.svg'
import fremenOrnithopter from './fremen-ornithopter.svg'
import fremenSandcrawler from './fremen-sandcrawler.svg'
import harkonnenCarryall from './harkonnen-carryall.svg'
import harkonnenHarvester from './harkonnen-harvester.svg'
import harkonnenOrnithopter from './harkonnen-ornithopter.svg'
import harkonnenSandcrawler from './harkonnen-sandcrawler.svg'
import fremenCarryallWreck from './fremen-carryall-wreck.svg'
import fremenHarvesterWreck from './fremen-harvester-wreck.svg'
import fremenOrnithopterWreck from './fremen-ornithopter-wreck.svg'
import fremenSandcrawlerWreck from './fremen-sandcrawler-wreck.svg'
import harkonnenCarryallWreck from './harkonnen-carryall-wreck.svg'
import harkonnenHarvesterWreck from './harkonnen-harvester-wreck.svg'
import harkonnenOrnithopterWreck from './harkonnen-ornithopter-wreck.svg'
import harkonnenSandcrawlerWreck from './harkonnen-sandcrawler-wreck.svg'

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

/** Top-down wrecks: the hull cracked in two, half-buried, with a sand drift across it. */
export const WRECK_ART: Record<Faction, Record<ShipType, string>> = {
  fremen: {
    ornithopter: fremenOrnithopterWreck,
    harvester: fremenHarvesterWreck,
    carryall: fremenCarryallWreck,
    sandcrawler: fremenSandcrawlerWreck,
  },
  harkonnen: {
    ornithopter: harkonnenOrnithopterWreck,
    harvester: harkonnenHarvesterWreck,
    carryall: harkonnenCarryallWreck,
    sandcrawler: harkonnenSandcrawlerWreck,
  },
}

/** The art a ship shows: its wreck once sunk, otherwise the healthy hull. */
export function shipArtFor(faction: Faction, type: ShipType, sunk: boolean): string {
  return (sunk ? WRECK_ART : SHIP_ART)[faction][type]
}

/** Maps a fleet ship (for example `harvester-b`) to its art design, falling back to its size. */
export function shipTypeOf(ship: { readonly id: string; readonly size: number }): ShipType {
  const base = ship.id.replace(/-[a-z]$/, '')
  const byId = SHIP_TYPES.find((t) => t === base)
  if (byId) return byId
  return SHIP_TYPES.find((t) => DESIGN_LENGTH[t] === ship.size) ?? 'harvester'
}
