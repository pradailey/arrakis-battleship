import { describe, expect, it } from 'vitest'
import { FLEET } from './fleet'
import { canStartBattle, shipsRemaining, startBattleHint } from './startBattle'
import type { PlacedShip } from './types'

const placed = (count: number): PlacedShip[] =>
  FLEET.slice(0, count).map((spec, r) => ({ ...spec, origin: { r, c: 0 }, orientation: 'h' }))

describe('shipsRemaining', () => {
  it('counts the ships that are not on the board yet', () => {
    expect(shipsRemaining([])).toBe(5)
    expect(shipsRemaining(placed(3))).toBe(2)
    expect(shipsRemaining(placed(5))).toBe(0)
  })

  it('counts by ship id, so the two harvesters are tracked separately', () => {
    const onlyB = placed(5).filter((s) => s.id !== 'harvester-a')
    expect(shipsRemaining(onlyB)).toBe(1)
  })
})

describe('canStartBattle', () => {
  it('is false until all five ships are placed', () => {
    for (let n = 0; n < 5; n++) expect(canStartBattle(placed(n), false)).toBe(false)
    expect(canStartBattle(placed(5), false)).toBe(true)
  })

  it('is false once the battle has already been started', () => {
    expect(canStartBattle(placed(5), true)).toBe(false)
  })
})

describe('startBattleHint', () => {
  it('says how many ships remain, with the right plural', () => {
    expect(startBattleHint(5)).toBe('5 ships left to place.')
    expect(startBattleHint(1)).toBe('1 ship left to place.')
  })

  it('stops inviting a click once the battle is starting', () => {
    expect(startBattleHint(0, true)).toMatch(/starting/i)
    expect(startBattleHint(0, true)).not.toMatch(/ready/i)
  })

  it('says the fleet is ready when nothing remains', () => {
    expect(startBattleHint(0)).toMatch(/ready/i)
    expect(startBattleHint(0)).not.toMatch(/left to place/)
  })
})
