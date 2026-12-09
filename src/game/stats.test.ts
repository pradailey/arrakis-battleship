import { describe, expect, it } from 'vitest'
import { chooseShot } from '../ai'
import { isSunk, randomFleet, viewOf } from './board'
import { FLEET } from './fleet'
import type { GameState } from './game'
import { aiFire, newGame, playerFire } from './game'
import type { MatchEvent, MatchRecord } from './match'
import { wormTally } from './match'
import { rocksForSeed } from './rocks'
import { createRng } from './rng'
import { accuracyPercent, matchStats, roundsPlayed, shipsSunkOn } from './stats'
import type { PlacedShip, Side } from './types'

const other = (side: Side): Side => (side === 'player' ? 'ai' : 'player')

const ship = (id: string, size: number, r: number, c: number, o: 'h' | 'v' = 'h'): PlacedShip => ({
  id,
  name: id,
  size,
  origin: { r, c },
  orientation: o,
})

const record = (events: MatchEvent[]): MatchRecord => ({
  version: 1,
  seed: 1,
  factions: { player: 'fremen', ai: 'harkonnen' },
  rocks: [{ r: 9, c: 9 }],
  fleets: {
    player: [ship('p1', 2, 0, 0), ship('p2', 3, 5, 5, 'v')],
    ai: [ship('a1', 2, 2, 2), ship('a2', 3, 7, 0)],
  },
  events,
})

const shot = (
  round: number,
  by: 'player' | 'ai',
  r: number,
  c: number,
  result: 'miss' | 'hit' | 'sunk' | 'rock',
): MatchEvent => ({ type: 'shot', round, by, coord: { r, c }, result })

describe('match stats', () => {
  it('starts at zero for a match with no events', () => {
    expect(matchStats(record([]))).toEqual({
      shots: 0,
      hits: 0,
      misses: 0,
      accuracy: 0,
      shipsLost: 0,
      enemyShipsSunk: 0,
      fleetSize: 2,
      enemyFleetSize: 2,
      turns: 0,
      power: { id: 'thumper', used: false, uses: 0, move: null, hits: 0 },
      worm: { hits: 0, marks: 0 },
    })
  })

  it('keeps worm hits and worm-marked sand out of shots, hits, misses and accuracy', () => {
    const worm = (by: Side, marks: number, hits: number): MatchEvent => ({
      type: 'worm-strike',
      round: 1,
      by,
      target: other(by),
      line: [
        { r: 2, c: 1 },
        { r: 2, c: 2 },
        { r: 2, c: 3 },
      ],
      hits: [
        { side: other(by), coord: { r: 2, c: 2 } },
        { side: other(by), coord: { r: 2, c: 3 } },
      ].slice(0, hits),
      marks: [{ r: 2, c: 1 }].slice(0, marks),
    })
    const shots = [shot(1, 'player', 0, 5, 'miss'), shot(1, 'player', 7, 0, 'hit')]
    const without = matchStats(record(shots))
    const withWorms = matchStats(record([...shots, worm('player', 1, 2), worm('ai', 1, 0)]))
    expect(withWorms).toMatchObject({ shots: 2, hits: 1, misses: 1, accuracy: 50 })
    expect({ ...withWorms, worm: without.worm, enemyShipsSunk: 0 }).toEqual({
      ...without,
      enemyShipsSunk: 0,
    })
    // The player's worm is recorded on its own; the enemy's worm is not the player's.
    expect(withWorms.worm).toEqual({ hits: 2, marks: 1 })
    // The worm's hits still count toward sinking ships: a1 (2,2)-(2,3) is gone.
    expect(withWorms.enemyShipsSunk).toBe(1)
  })

  it('counts rock shots as misses in shots and accuracy', () => {
    const stats = matchStats(
      record([
        shot(1, 'player', 2, 2, 'hit'),
        shot(1, 'ai', 4, 4, 'miss'),
        shot(2, 'player', 9, 9, 'rock'),
        shot(2, 'ai', 4, 5, 'miss'),
        shot(3, 'player', 2, 3, 'sunk'),
        shot(3, 'ai', 4, 6, 'miss'),
        shot(4, 'player', 0, 9, 'miss'),
      ]),
    )
    expect(stats.shots).toBe(4)
    expect(stats.hits).toBe(2)
    expect(stats.misses).toBe(2)
    expect(stats.accuracy).toBe(50)
    expect(stats.enemyShipsSunk).toBe(1)
    expect(stats.turns).toBe(4)
  })

  it('only counts the player shots, not the enemy ones', () => {
    const stats = matchStats(record([shot(1, 'ai', 0, 0, 'hit'), shot(1, 'ai', 0, 1, 'sunk')]))
    expect(stats.shots).toBe(0)
    expect(stats.accuracy).toBe(0)
    expect(stats.shipsLost).toBe(1)
  })

  it('counts ships the worm finished off as lost, on either side', () => {
    const events: MatchEvent[] = [
      shot(1, 'ai', 5, 5, 'hit'),
      {
        type: 'worm-strike',
        marks: [],
        round: 5,
        by: 'ai',
        target: 'player',
        line: [
          { r: 6, c: 5 },
          { r: 7, c: 5 },
          { r: 8, c: 5 },
        ],
        hits: [
          { side: 'player', coord: { r: 6, c: 5 } },
          { side: 'player', coord: { r: 7, c: 5 } },
        ],
      },
      {
        type: 'worm-strike',
        marks: [],
        round: 5,
        by: 'player',
        target: 'ai',
        line: [
          { r: 7, c: 0 },
          { r: 7, c: 1 },
          { r: 7, c: 2 },
        ],
        hits: [{ side: 'ai', coord: { r: 7, c: 0 } }],
      },
    ]
    const rec = record(events)
    expect(shipsSunkOn(rec, 'player')).toBe(1)
    expect(shipsSunkOn(rec, 'ai')).toBe(0)
    expect(roundsPlayed(rec)).toBe(5)
  })

  it('ignores a player hit on the enemy board when counting the player losses', () => {
    const rec = record([shot(1, 'player', 0, 0, 'hit'), shot(2, 'player', 0, 1, 'hit')])
    expect(shipsSunkOn(rec, 'player')).toBe(0)
  })

  it('rounds accuracy down and guards bad input', () => {
    expect(accuracyPercent(1, 3)).toBe(33)
    expect(accuracyPercent(199, 200)).toBe(99)
    expect(accuracyPercent(5, 5)).toBe(100)
    expect(accuracyPercent(0, 0)).toBe(0)
    expect(accuracyPercent(3, 0)).toBe(0)
    expect(accuracyPercent(Number.NaN, 4)).toBe(0)
    expect(accuracyPercent(9, 4)).toBe(100)
  })

  it('agrees with the final boards across full AI-vs-AI matches', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rocks = rocksForSeed(seed)
      let s: GameState = newGame(randomFleet(createRng(seed + 1000), FLEET, rocks), seed)
      const playerRng = createRng(seed * 7)
      const aiRng = createRng(seed * 13)
      let playerShots = 0
      let playerHits = 0
      while (s.phase !== 'over') {
        const isPlayer = s.phase === 'player-turn'
        const target = isPlayer ? s.ai : s.player
        const coord = chooseShot(
          viewOf(target),
          isPlayer ? 'easy' : 'hard',
          isPlayer ? playerRng : aiRng,
        )
        const res = isPlayer ? playerFire(s, coord) : aiFire(s, coord)
        if (!res.ok) throw new Error(res.reason)
        if (isPlayer) {
          playerShots++
          const result = res.events[0]?.type === 'shot' ? res.events[0].result : 'miss'
          if (result === 'hit' || result === 'sunk') playerHits++
        }
        s = res.state
      }
      const stats = matchStats(s.match)
      // Worms marked sand and hit ships in these games, yet the player's numbers are only shots.
      expect(stats.worm).toEqual(wormTally(s.match, 'player'))
      expect(stats.shots).toBe(playerShots)
      expect(stats.hits).toBe(playerHits)
      expect(stats.misses).toBe(playerShots - playerHits)
      expect(stats.turns).toBe(s.round)
      expect(stats.shipsLost).toBe(s.player.ships.filter((p) => isSunk(s.player, p)).length)
      expect(stats.enemyShipsSunk).toBe(s.ai.ships.filter((a) => isSunk(s.ai, a)).length)
    }
  })
})
