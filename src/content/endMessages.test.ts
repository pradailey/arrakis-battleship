import { describe, expect, it } from 'vitest'
import type { FactionId } from '../game/faction'
import { DEFAULT_FACTION, FACTIONS } from '../game/faction'
import { MAX_CONSECUTIVE_SKIPS } from '../shared/protocol'
import type { EndResult, MatchOutcome } from './endMessages'
import {
  DEFAULT_END_MESSAGES,
  DRAW_END_MESSAGE,
  DRAW_END_MESSAGES,
  END_MESSAGES,
  getEndMessagePool,
  mpEndMessage,
  pickEndMessage,
} from './endMessages'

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

describe('pickEndMessage without repeats and with fallbacks', () => {
  const RESULTS: readonly EndResult[] = ['win', 'lose', 'draw']

  it('never returns the previous headline, whatever the rng says', () => {
    for (const faction of FACTIONS) {
      for (const outcome of RESULTS) {
        for (const roll of [0, 0.2, 0.5, 0.8, 0.999, 1, -1, Number.NaN]) {
          let previous: string | null = null
          for (let i = 0; i < 20; i++) {
            const next = pickEndMessage(faction, outcome, () => roll, { previous })
            expect(next.headline).not.toBe(previous)
            previous = next.headline
          }
        }
      }
    }
  })

  it('still reaches every other message in the pool when avoiding the previous one', () => {
    const pool = getEndMessagePool('harkonnen', 'lose')
    const previous = pool[2]!.headline
    const seen = new Set<string>()
    for (let i = 0; i < pool.length; i++) {
      const roll = (i + 0.5) / (pool.length - 1)
      seen.add(
        pickEndMessage('harkonnen', 'lose', () => Math.min(roll, 0.99), { previous }).headline,
      )
    }
    expect(seen).toEqual(
      new Set(pool.filter((m) => m.headline !== previous).map((m) => m.headline)),
    )
  })

  it('returns the only message of a one-entry pool even if it was shown last', () => {
    const only = { headline: 'ONLY ONE', subline: 'Single entry.' }
    const pools = { fremen: { win: [only] } }
    expect(pickEndMessage('fremen', 'win', () => 0.5, { previous: 'ONLY ONE', pools })).toBe(only)
  })

  it('falls back to the default pool when a pool is missing or empty', () => {
    const pools = { fremen: { win: [] } }
    expect(DEFAULT_END_MESSAGES.win).toContain(pickEndMessage('fremen', 'win', () => 0, { pools }))
    expect(DEFAULT_END_MESSAGES.lose).toContain(
      pickEndMessage('harkonnen', 'lose', () => 0, { pools }),
    )
    expect(DEFAULT_END_MESSAGES.win).toContain(
      pickEndMessage('nope' as FactionId, 'win', () => 0, { pools: {} }),
    )
  })

  it('treats an unknown faction as the default faction', () => {
    expect(pickEndMessage('nope' as FactionId, 'lose', () => 0)).toBe(
      getEndMessagePool(DEFAULT_FACTION, 'lose')[0],
    )
  })

  it('has a draw pool with several original entries, led by the original draw message', () => {
    expect(DRAW_END_MESSAGES[0]).toBe(DRAW_END_MESSAGE)
    expect(DRAW_END_MESSAGES.length).toBeGreaterThanOrEqual(3)
    expect(DEFAULT_END_MESSAGES.draw).toBe(DRAW_END_MESSAGES)
    for (const faction of FACTIONS) {
      expect(DRAW_END_MESSAGES).toContain(pickEndMessage(faction, 'draw', () => 0.6))
    }
  })
})

describe('mpEndMessage', () => {
  it('names an opponent forfeit for both forfeit reasons when the local player wins', () => {
    for (const reason of ['forfeit-inactivity', 'forfeit-disconnect'] as const) {
      const msg = mpEndMessage(reason, 'win')
      expect(msg?.ending).toBe('opponent-forfeited')
      expect(msg?.headline).toBe('OPPONENT FORFEITED')
    }
    expect(mpEndMessage('forfeit-inactivity', 'win')?.subline).not.toBe(
      mpEndMessage('forfeit-disconnect', 'win')?.subline,
    )
  })

  it('names the opponent leaving when the local player wins by opponent-left', () => {
    const msg = mpEndMessage('opponent-left', 'win')
    expect(msg?.ending).toBe('opponent-left')
    expect(msg?.headline).toBe('OPPONENT LEFT')
  })

  it('tells the local player they forfeited when they lose by forfeit', () => {
    for (const reason of ['forfeit-inactivity', 'forfeit-disconnect'] as const) {
      expect(mpEndMessage(reason, 'lose')?.ending).toBe('you-forfeited')
    }
  })

  it('keeps the faction pools for sunk fleets, draws, single-player and impossible pairs', () => {
    expect(mpEndMessage('fleet-sunk', 'win')).toBeNull()
    expect(mpEndMessage('fleet-sunk', 'lose')).toBeNull()
    expect(mpEndMessage(null, 'win')).toBeNull()
    expect(mpEndMessage(undefined, 'lose')).toBeNull()
    expect(mpEndMessage('forfeit-disconnect', 'draw')).toBeNull()
    expect(mpEndMessage('opponent-left', 'lose')).toBeNull()
  })

  it('matches the server skip limit in the inactivity copy', () => {
    expect(MAX_CONSECUTIVE_SKIPS).toBe(3)
    expect(mpEndMessage('forfeit-inactivity', 'win')?.subline).toContain('three turns')
  })
})
