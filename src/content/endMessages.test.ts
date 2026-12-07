import { describe, expect, it } from 'vitest'
import { FACTIONS } from '../game/faction'
import type { MatchOutcome } from './endMessages'
import { DRAW_END_MESSAGE, END_MESSAGES, getEndMessagePool, pickEndMessage } from './endMessages'

const OUTCOMES: readonly MatchOutcome[] = ['win', 'lose']

describe('endMessages', () => {
  it('has four non-empty pools with 4-5 original entries each', () => {
    const headlines = new Set<string>()
    for (const faction of FACTIONS) {
      for (const outcome of OUTCOMES) {
        const pool = getEndMessagePool(faction, outcome)
        expect(pool.length).toBeGreaterThanOrEqual(4)
        expect(pool.length).toBeLessThanOrEqual(5)
        for (const entry of pool) {
          expect(entry.headline.trim().length).toBeGreaterThan(0)
          expect(entry.subline.trim().length).toBeGreaterThan(0)
          headlines.add(entry.headline)
        }
      }
    }
    expect(headlines.size).toBe(20)
    expect(DRAW_END_MESSAGE.headline.length).toBeGreaterThan(0)
    expect(DRAW_END_MESSAGE.subline.length).toBeGreaterThan(0)
  })

  it('selects from the exact pool for each faction and result', () => {
    for (const faction of FACTIONS) {
      for (const outcome of OUTCOMES) {
        const pool = END_MESSAGES[faction][outcome]
        const first = pickEndMessage(faction, outcome, () => 0)
        const last = pickEndMessage(faction, outcome, () => 0.99)
        expect(first).toBe(pool[0])
        expect(last).toBe(pool[pool.length - 1])
        expect(pool).toContain(pickEndMessage(faction, outcome, () => 0.5))
      }
    }
  })

  it('keeps the four pools distinct from one another', () => {
    const fremenWin = new Set(getEndMessagePool('fremen', 'win').map((m) => m.headline))
    const fremenLose = new Set(getEndMessagePool('fremen', 'lose').map((m) => m.headline))
    const harkWin = new Set(getEndMessagePool('harkonnen', 'win').map((m) => m.headline))
    const harkLose = new Set(getEndMessagePool('harkonnen', 'lose').map((m) => m.headline))

    for (const h of fremenWin) {
      expect(fremenLose.has(h)).toBe(false)
      expect(harkWin.has(h)).toBe(false)
      expect(harkLose.has(h)).toBe(false)
    }
    for (const h of harkWin) {
      expect(harkLose.has(h)).toBe(false)
      expect(fremenLose.has(h)).toBe(false)
    }
  })
})
