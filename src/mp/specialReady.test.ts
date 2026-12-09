import { describe, expect, it } from 'vitest'
import { createRng, FLEET, randomFleet, rocksForSeed } from '../game'
import type { MatchSessionState, SessionBattleEvent } from '../shared/session'
import { LocalMatchSession } from './localSession'
import { specialReadyForSession } from './sessionAdapters'

const SEED = 4242
const base = new LocalMatchSession({
  playerShips: randomFleet(createRng(1), FLEET, rocksForSeed(SEED)),
  difficulty: 'easy',
  seed: SEED,
  playerFaction: 'harkonnen',
  aiSeed: 7,
}).getState()

const at = (moves: number, charges: number): MatchSessionState => ({
  ...base,
  moves: { ...base.moves, player: moves },
  charges: { ...base.charges, player: charges },
})
const shot: SessionBattleEvent = {
  type: 'shot',
  by: 'player',
  coord: { r: 0, c: 0 },
  result: 'miss',
}

describe('specialReadyForSession', () => {
  it('fires on the 7th, 14th and 21st own move, with the cap flagged once charges are full', () => {
    expect(specialReadyForSession(at(6, 0), at(7, 1), [shot])).toEqual({
      power: 'lasgun',
      charges: 1,
      full: false,
    })
    expect(specialReadyForSession(at(13, 1), at(14, 2), [shot])?.full).toBe(false)
    expect(specialReadyForSession(at(20, 2), at(21, 2), [shot])?.full).toBe(true)
  })

  it('stays quiet on other moves, opponent moves and game over', () => {
    expect(specialReadyForSession(at(5, 0), at(6, 0), [shot])).toBeNull()
    expect(specialReadyForSession(at(7, 1), at(7, 1), [{ ...shot, by: 'ai' }])).toBeNull()
    expect(specialReadyForSession(at(6, 0), { ...at(7, 1), phase: 'over' }, [shot])).toBeNull()
  })
})
