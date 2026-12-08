/** Seeded PRNG (mulberry32). The state is a plain number so it can live in game state. */
export type Rng = {
  next(): number
  int(maxExclusive: number): number
  readonly state: number
}

export function createRng(seed: number): Rng {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (maxExclusive) => Math.floor(next() * maxExclusive),
    get state() {
      return s
    },
  }
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 32) >>> 0
}

/**
 * Reads a fixed match seed from a URL query (`?seed=42`) so a match can be replayed, or `null`
 * when none is given. Only whole numbers from 0 to 2^32 - 1 are accepted.
 */
export function seedFromQuery(search: string): number | null {
  const raw = new URLSearchParams(search).get('seed')
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null
  const seed = Number(raw)
  return seed <= 0xffffffff ? seed : null
}
