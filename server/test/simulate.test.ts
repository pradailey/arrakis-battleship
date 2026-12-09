import { describe, expect, it } from 'vitest'
import { playScriptedMatch } from './bots'

describe('scripted server matches', () => {
  it('60 clean matches all end with a fleet sunk', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = playScriptedMatch(seed * 7919)
      expect(r.over.reason).toBe('fleet-sunk')
    }
  })

  it('60 matches with cheating, duplicates, timeouts, reconnects and evictions stay legal and end', () => {
    const reasons = new Set<string>()
    for (let seed = 1; seed <= 60; seed++) {
      const r = playScriptedMatch(seed * 104729, {
        chaos: {
          outOfTurn: 0.1,
          duplicate: 0.1,
          repeatShot: 0.1,
          timeout: 0.08,
          reconnect: 0.03,
          evict: 0.05,
        },
      })
      reasons.add(r.over.reason)
      expect(r.over.fleets.host).toHaveLength(5)
    }
    expect(reasons.has('fleet-sunk')).toBe(true)
  })
})
