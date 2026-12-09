import { describe, expect, it } from 'vitest'
import { ROOM_CODE_ALPHABET, roomCodeSchema } from '../../src/shared/protocol'
import { coinFlip, generateRoomCode, generateSeed, generateToken } from '../src/random'

describe('room codes', () => {
  it('use only the unambiguous alphabet, at the requested length', () => {
    for (let i = 0; i < 2000; i++) {
      const code = generateRoomCode()
      expect(code).toHaveLength(6)
      expect(roomCodeSchema.safeParse(code).success).toBe(true)
      for (const ch of code) expect(ROOM_CODE_ALPHABET).toContain(ch)
      expect(code).not.toMatch(/[01OI]/)
    }
    expect(generateRoomCode(undefined, 5)).toHaveLength(5)
  })

  it('are effectively unique', () => {
    const codes = new Set(Array.from({ length: 1000 }, () => generateRoomCode()))
    expect(codes.size).toBeGreaterThanOrEqual(999)
  })

  it('cover the whole alphabet without bias from the byte range', () => {
    const counts = new Map<string, number>()
    for (let i = 0; i < 3000; i++)
      for (const ch of generateRoomCode()) counts.set(ch, (counts.get(ch) ?? 0) + 1)
    expect(counts.size).toBe(ROOM_CODE_ALPHABET.length)
    for (const n of counts.values()) expect(n).toBeGreaterThan(400)
  })

  it('map each random byte evenly onto the 32-character alphabet', () => {
    const bytes = [0, 31, 32, 63, 255, 1]
    let i = 0
    const code = generateRoomCode(
      (n) => Uint8Array.from({ length: n }, () => bytes[i++ % bytes.length]!),
      6,
    )
    expect(code).toBe('A9A9' + ROOM_CODE_ALPHABET[255 % 32] + 'B')
  })
})

describe('seat tokens, seeds and the coin flip', () => {
  it('tokens are long, URL-safe and unique', () => {
    const tokens = new Set(Array.from({ length: 500 }, () => generateToken()))
    expect(tokens.size).toBe(500)
    for (const t of tokens) expect(t).toMatch(/^[A-Za-z0-9_-]{32,}$/)
  })

  it('seeds are 32-bit unsigned and the coin flip lands on both seats', () => {
    const seeds = Array.from({ length: 200 }, () => generateSeed())
    for (const s of seeds) expect(s >>> 0).toBe(s)
    const flips = new Set(Array.from({ length: 200 }, () => coinFlip()))
    expect(flips).toEqual(new Set(['host', 'guest']))
  })
})
