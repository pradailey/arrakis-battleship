import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ALLOWED_ORIGINS,
  DEFAULT_CONFIG,
  configFromEnv,
  isOriginAllowed,
  parseOrigins,
} from '../src/config'

describe('server config', () => {
  it('defaults include the dev servers and the live site', () => {
    expect(DEFAULT_ALLOWED_ORIGINS).toEqual(
      expect.arrayContaining([
        'http://localhost:5173',
        'http://localhost:4173',
        'https://pradailey.github.io',
      ]),
    )
    expect(configFromEnv({})).toEqual(DEFAULT_CONFIG)
  })

  it('reads allowed origins and limits from the environment', () => {
    const c = configFromEnv({
      ALLOWED_ORIGINS: ' https://a.example/ , https://b.example,, ',
      MAX_MESSAGE_BYTES: '1024',
      RATE_LIMIT_MESSAGES: 5,
      TURN_TIMEOUT_MS: '30000',
    })
    expect(c.allowedOrigins).toEqual(['https://a.example', 'https://b.example'])
    expect(c.maxMessageBytes).toBe(1024)
    expect(c.rateLimitMessages).toBe(5)
    expect(c.turnTimeoutMs).toBe(30000)
    expect(c.reconnectGraceMs).toBe(DEFAULT_CONFIG.reconnectGraceMs)
  })

  it('ignores junk values instead of disabling a limit', () => {
    const c = configFromEnv({
      MAX_MESSAGE_BYTES: 'lots',
      RATE_LIMIT_MESSAGES: '-1',
      ROOM_IDLE_TTL_MS: '0',
      ALLOWED_ORIGINS: ' , ',
    })
    expect(c).toEqual(DEFAULT_CONFIG)
    expect(parseOrigins(42)).toBeNull()
  })

  it('matches origins exactly and rejects a missing Origin header', () => {
    expect(isOriginAllowed('https://pradailey.github.io', DEFAULT_CONFIG)).toBe(true)
    expect(isOriginAllowed('https://pradailey.github.io.evil.example', DEFAULT_CONFIG)).toBe(false)
    expect(isOriginAllowed('http://localhost:9999', DEFAULT_CONFIG)).toBe(false)
    expect(isOriginAllowed(null, DEFAULT_CONFIG)).toBe(false)
  })
})
