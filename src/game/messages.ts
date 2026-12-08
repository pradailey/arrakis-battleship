import type { GameEvent } from './game'
import type { Coord } from './types'
import { wormRow } from './worm'

export const HIT_TEXT = 'Spice spilled'
export const MISS_TEXT = 'Shifting sands'
export const SUNK_TEXT = 'Lost to the desert.'
export const ROCK_TEXT = 'Shot struck a boulder: shot wasted'

export const coordLabel = ({ r, c }: Coord): string => `${String.fromCharCode(65 + c)}${r + 1}`

export function describeEvent(event: GameEvent): string {
  switch (event.type) {
    case 'shot': {
      const who = event.by === 'player' ? 'You fire' : 'Enemy fires'
      const at = `${who} at ${coordLabel(event.coord)}`
      if (event.result === 'miss') return `${at}: ${MISS_TEXT}.`
      if (event.result === 'rock') return `${at}. ${ROCK_TEXT}.`
      if (event.result === 'hit') return `${at}: ${HIT_TEXT}!`
      const owner = event.by === 'player' ? 'Enemy' : 'Your'
      return `${at}: ${HIT_TEXT}! ${owner} ${event.ship?.name ?? 'ship'} is ${SUNK_TEXT}`
    }
    case 'worm-warning': {
      const dunes = event.target === 'player' ? 'your dunes' : 'the enemy dunes'
      const when = event.by === 'player' ? 'your next move' : "the enemy's next move"
      return `Worm sign near row ${wormRow(event.line)} on ${dunes}: it strikes after ${when}.`
    }
    case 'worm-strike': {
      const fleet = event.target === 'player' ? 'your fleet' : 'the enemy fleet'
      const sunk = event.sunk.map(
        (s) => `${s.side === 'player' ? 'Your' : 'Enemy'} ${s.ship.name} is ${SUNK_TEXT}`,
      )
      const hits = event.hits.length
      const tally = hits === 0 ? 'no cells hit' : `${hits} cell${hits === 1 ? '' : 's'} hit`
      return [`The worm strikes ${fleet}: ${tally}.`, ...sunk].join(' ')
    }
    case 'game-over':
      if (event.winner === 'player') return 'Victory. The enemy fleet is lost to the desert.'
      if (event.winner === 'ai') return 'Defeat. Your fleet is lost to the desert.'
      return 'The worm takes everyone. No one rules the dunes today.'
  }
}
