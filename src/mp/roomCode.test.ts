import { describe, expect, it } from 'vitest'
import {
  buildShareLink,
  errorMessageForCode,
  normalizeRoomCode,
  roomCodeFromQuery,
  validateRoomCode,
} from './roomCode'
import { checkServerHealth, getMpServerUrl, toHttpUrl, toWebSocketUrl } from './serverConfig'

describe('roomCode helpers', () => {
  it('normalizes pasted codes by trimming, removing spaces/hyphens, and uppercasing', () => {
    expect(normalizeRoomCode('  k7m 9pq  ')).toBe('K7M9PQ')
    expect(normalizeRoomCode('ab-cd-ef')).toBe('ABCDEF')
    expect(normalizeRoomCode('\tk7m9pq\n')).toBe('K7M9PQ')
  })

  it('validates 5-6 char codes from the unambiguous alphabet', () => {
    expect(validateRoomCode('k7m9pq')).toEqual({ ok: true, code: 'K7M9PQ' })
    expect(validateRoomCode('  abcde  ')).toEqual({ ok: true, code: 'ABCDE' })
  })

  it('rejects empty, wrong-length, and ambiguous-character codes with clear messages', () => {
    const empty = validateRoomCode('   ')
    expect(empty.ok).toBe(false)
    if (!empty.ok) expect(empty.error).toMatch(/enter a room code/i)

    const short = validateRoomCode('ABC')
    expect(short.ok).toBe(false)
    if (!short.ok) expect(short.error).toMatch(/5 to 6/i)

    const long = validateRoomCode('ABCDEFG')
    expect(long.ok).toBe(false)
    if (!long.ok) expect(long.error).toMatch(/5 to 6/i)

    for (const bad of ['K7M9P0', 'K7M9PO', 'K7M9P1', 'K7M9PI']) {
      const res = validateRoomCode(bad)
      expect(res.ok).toBe(false)
      if (!res.ok) expect(res.error).toMatch(/invalid character/i)
    }
  })

  it('builds and parses /?room=CODE share links', () => {
    const link = buildShareLink('https://pradailey.github.io', '/dune-battleship/', 'k7m9pq')
    expect(link).toBe('https://pradailey.github.io/dune-battleship/?room=K7M9PQ')
    const url = new URL(link)
    expect(roomCodeFromQuery(url.search)).toBe('K7M9PQ')
    expect(roomCodeFromQuery('')).toBeNull()
    expect(roomCodeFromQuery('?seed=42')).toBeNull()
  })

  it('maps error states to clear user-facing copy', () => {
    expect(errorMessageForCode('ROOM_NOT_FOUND')).toMatch(/not found/i)
    expect(errorMessageForCode('ROOM_EXPIRED')).toMatch(/expired/i)
    expect(errorMessageForCode('ROOM_FULL')).toMatch(/full/i)
    expect(errorMessageForCode('CONNECTION_FAILED')).toMatch(/connect/i)
    expect(errorMessageForCode('SERVER_UNAVAILABLE')).toMatch(/unavailable/i)
  })
})

describe('serverConfig', () => {
  it('resolves and trims server URLs or returns null when unset', () => {
    expect(getMpServerUrl(null)).toBeNull()
    expect(getMpServerUrl('   ')).toBeNull()
    expect(getMpServerUrl('https://mp.example.com/')).toBe('https://mp.example.com')
  })

  it('converts between HTTP(S) and WS(S) URLs', () => {
    expect(toWebSocketUrl('https://mp.example.com/', '/ws')).toBe('wss://mp.example.com/ws')
    expect(toWebSocketUrl('http://localhost:8787', 'ws?room=K7M9PQ')).toBe(
      'ws://localhost:8787/ws?room=K7M9PQ',
    )
    expect(toHttpUrl('wss://mp.example.com', '/health')).toBe('https://mp.example.com/health')
  })

  it('checks server health without throwing on errors', async () => {
    const okFetch = (async () => ({ ok: true }) as Response) as unknown as typeof fetch
    const badFetch = (async () => ({ ok: false }) as Response) as unknown as typeof fetch
    const errFetch = (async () => {
      throw new Error('network down')
    }) as unknown as typeof fetch

    expect(await checkServerHealth('https://mp.example.com', { fetchImpl: okFetch })).toBe(true)
    expect(await checkServerHealth('https://mp.example.com', { fetchImpl: badFetch })).toBe(false)
    expect(await checkServerHealth('https://mp.example.com', { fetchImpl: errFetch })).toBe(false)
  })
})
