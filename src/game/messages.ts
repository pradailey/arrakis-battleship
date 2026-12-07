import type { GameEvent } from './game'
import type { Coord } from './types'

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
    case 'worm-warning':
      return `Worm sign! The sandworm will rise at ${event.line.map(coordLabel).join(', ')} next turn.`
    case 'worm-strike': {
      const sunk = event.sunk.map(
        (s) => `${s.side === 'player' ? 'Your' : 'Enemy'} ${s.ship.name} is ${SUNK_TEXT}`,
      )
      const hits = event.hits.length
      const base =
        hits === 0
          ? 'The sandworm surfaces and swallows only sand.'
          : `The sandworm surfaces! ${hits} hull section${hits === 1 ? '' : 's'} swallowed.`
      return [base, ...sunk].join(' ')
    }
    case 'game-over':
      if (event.winner === 'player') return 'Victory. The enemy fleet is lost to the desert.'
      if (event.winner === 'ai') return 'Defeat. Your fleet is lost to the desert.'
      return 'The worm takes everyone. No one rules the dunes today.'
  }
}
