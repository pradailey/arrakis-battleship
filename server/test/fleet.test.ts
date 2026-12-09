import { describe, expect, it } from 'vitest'
import { FLEET } from '../../src/game/fleet'
import type { ProtocolPlacedShip } from '../../src/shared/protocol'
import { validateFleet } from '../src/fleet'

/** One ship per row, starting at column 0. */
const legal = (): ProtocolPlacedShip[] =>
  FLEET.map((s, r) => ({
    id: s.id,
    name: s.name,
    size: s.size,
    origin: { r: r * 2, c: 0 },
    orientation: 'h',
  }))

const edit = (i: number, patch: Partial<ProtocolPlacedShip>) =>
  legal().map((s, j) => (j === i ? { ...s, ...patch } : s))

describe('validateFleet', () => {
  it('accepts the standard fleet and returns clean copies', () => {
    const res = validateFleet(legal(), [])
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.ships.map((s) => s.id)).toEqual(FLEET.map((s) => s.id))
  })

  it('rejects a missing, an extra or a duplicated ship', () => {
    expect(validateFleet(legal().slice(1), [])).toEqual({ ok: false, reason: 'wrong-ships' })
    expect(
      validateFleet([...legal(), { ...legal()[4]!, origin: { r: 9, c: 8 } }], []),
    ).toMatchObject({ ok: false })
    const dup = legal()
    dup[3] = { ...dup[2]!, origin: { r: 6, c: 0 } }
    expect(validateFleet(dup, [])).toEqual({ ok: false, reason: 'wrong-ships' })
  })

  it('rejects a ship with a forged size or name (a 1-cell Sandcrawler is a cheat)', () => {
    expect(validateFleet(edit(0, { size: 1 }), [])).toEqual({ ok: false, reason: 'wrong-ships' })
    expect(validateFleet(edit(1, { name: 'Battleship' }), [])).toEqual({
      ok: false,
      reason: 'wrong-ships',
    })
    expect(validateFleet(edit(4, { id: 'dreadnought' }), [])).toEqual({
      ok: false,
      reason: 'wrong-ships',
    })
  })

  it('rejects a ship that runs off the board', () => {
    expect(validateFleet(edit(0, { origin: { r: 0, c: 7 } }), [])).toEqual({
      ok: false,
      reason: 'out-of-bounds',
    })
    expect(validateFleet(edit(1, { origin: { r: 8, c: 0 }, orientation: 'v' }), [])).toEqual({
      ok: false,
      reason: 'out-of-bounds',
    })
  })

  it('rejects overlapping ships', () => {
    expect(validateFleet(edit(1, { origin: { r: 0, c: 2 } }), [])).toEqual({
      ok: false,
      reason: 'overlap',
    })
    expect(validateFleet(edit(4, { origin: { r: 0, c: 4 }, orientation: 'v' }), [])).toEqual({
      ok: false,
      reason: 'overlap',
    })
  })

  it('rejects a ship on a boulder', () => {
    expect(validateFleet(legal(), [{ r: 0, c: 3 }])).toEqual({ ok: false, reason: 'rock' })
    expect(validateFleet(legal(), [{ r: 1, c: 3 }]).ok).toBe(true)
  })
})
