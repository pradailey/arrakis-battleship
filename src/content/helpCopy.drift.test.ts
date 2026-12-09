import { describe, expect, it, vi } from 'vitest'

vi.mock('../game/powers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../game/powers')>()),
  POWER_RECHARGE_MOVES: 11,
  POWER_MAX_CHARGES: 4,
  THUMPER_RADIUS: 2,
  LASGUN_LENGTH: 6,
}))
vi.mock('../game/worm', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../game/worm')>()),
  WORM_INTERVAL: 8,
  WORM_LENGTH: 4,
}))
vi.mock('../shared/protocol', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../shared/protocol')>()),
  ROOM_CODE_MIN_LENGTH: 4,
  ROOM_CODE_MAX_LENGTH: 8,
  TURN_TIMEOUT_MS: 5 * 60 * 1000,
  MAX_CONSECUTIVE_SKIPS: 4,
  RECONNECT_GRACE_MS: 45 * 1000,
}))

const { HELP_STEPS, LASGUN_AREA, PICTURE_ALT, THUMPER_AREA } = await import('./helpCopy')

describe('How to Play copy follows the constants', () => {
  it('changes its numbers when the gameplay constants change', () => {
    const text = HELP_STEPS.flatMap((s) => s.lines).join(' ')
    expect(THUMPER_AREA).toBe('5x5')
    expect(LASGUN_AREA).toBe('6x1')
    expect(text).toContain('Every 8 of your moves')
    expect(text).toContain('4 cells pulse')
    expect(text).toContain('You earn a charge every 11 moves. You can store up to 4.')
    expect(text).toContain('hits a 5x5 area')
    expect(text).toContain('hits a 6x1 line')
    expect(text).toContain('4–8 character code')
    expect(text).toContain('5 minutes (4 skips in a row forfeits)')
    expect(text).toContain('45 seconds to reconnect')
    expect(PICTURE_ALT.thumper).toContain('5x5')
    expect(text).not.toMatch(/\b(7|3x3|9x1|60)\b/)
  })
})
