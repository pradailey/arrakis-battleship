import { describe, expect, it } from 'vitest'
import { seedFromQuery } from './rng'

describe('seedFromQuery', () => {
  it('reads a whole-number seed from the query string', () => {
    expect(seedFromQuery('?seed=42')).toBe(42)
    expect(seedFromQuery('?gallery=1&seed=0')).toBe(0)
    expect(seedFromQuery('?seed=4294967295')).toBe(4294967295)
  })

  it.each([
    '',
    '?',
    '?seed=',
    '?seed=-1',
    '?seed=1.5',
    '?seed=abc',
    '?seed=4294967296',
    '?seed=1e3',
  ])('ignores a missing or invalid seed in %j', (search) => {
    expect(seedFromQuery(search)).toBeNull()
  })
})
