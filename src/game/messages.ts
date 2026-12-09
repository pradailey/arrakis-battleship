import { wormCancelLine, wormSkipLine, wormTurnLine } from '../content/battleCopy'
import type { GameEvent } from './game'
import { NORMAL_WEAPONS } from './powers'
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
      const weapon = NORMAL_WEAPONS[event.weapon ?? (event.by === 'player' ? 'maula' : 'artillery')]
      const who = event.by === 'player' ? 'Your' : 'Enemy'
      const at = `${who} ${weapon.shot} ${weapon.verb} ${coordLabel(event.coord)}`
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
      const turned = event.warned ? [wormTurnLine(wormRow(event.warned), wormRow(event.line))] : []
      return [...turned, `The worm strikes ${fleet}: ${tally}.`, ...sunk].join(' ')
    }
    case 'worm-skip': {
      const dunes = event.target === 'player' ? 'your dunes' : 'the enemy dunes'
      return event.warned
        ? wormCancelLine(dunes, wormRow(event.warned))
        : wormSkipLine(dunes)
    }
    case 'power':
      return describePower(event)
    case 'game-over':
      if (event.winner === 'player') return 'Victory. The enemy fleet is lost to the desert.'
      if (event.winner === 'ai') return 'Defeat. Your fleet is lost to the desert.'
      return 'The worm takes everyone. No one rules the dunes today.'
  }
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const cellTally = (n: number) => (n === 0 ? 'no cells hit' : `${n} cell${n === 1 ? '' : 's'} hit`)

function describePower(event: Extract<GameEvent, { type: 'power' }>): string {
  const mine = event.by === 'player'
  const { coord, orientation } = event.target
  const head =
    event.power === 'thumper'
      ? `${mine ? 'Thumper' : 'Enemy thumper'} planted at ${coordLabel(coord)}`
      : `${mine ? 'Lasgun' : 'Enemy lasgun'} beam sweeps ${
          orientation === 'v' ? `column ${coordLabel(coord).charAt(0)}` : `row ${coord.r + 1}`
        }`
  if (!event.landed) return `${head}, but the battle is already decided.`
  const hits = event.shots.filter((s) => s.result === 'hit' || s.result === 'sunk').length
  const body =
    event.power === 'thumper'
      ? `: the worm answers. ${capitalize(cellTally(hits))}.`
      : `: ${cellTally(hits)}.`
  const friendly = event.friendly.length
  const own =
    friendly === 0
      ? []
      : [
          `It also hits ${friendly} cell${friendly === 1 ? '' : 's'} of ${mine ? 'your' : 'their'} own fleet.`,
        ]
  const sunk = event.sunk.map(
    (s) => `${s.side === 'player' ? 'Your' : 'Enemy'} ${s.ship.name} is ${SUNK_TEXT}`,
  )
  return [`${head}${body}`, ...own, ...sunk].join(' ')
}
