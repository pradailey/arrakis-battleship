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

const { GLOSSARY, NEWCOMER_PICTURE_ALT, NEWCOMER_SECTIONS, QUICK_FACTS } =
  await import('./newcomerCopy')

describe('Newcomer Quick Guide copy follows the constants', () => {
  it('updates section copy, quick facts, glossary, and alt text when gameplay constants change', () => {
    const sectionsText = NEWCOMER_SECTIONS.flatMap((s) => [s.summary, ...s.lines]).join(' ')
    const factsText = QUICK_FACTS.map((f) => `${f.label}: ${f.value}`).join(' ')
    const glossaryText = GLOSSARY.map((g) => `${g.term}: ${g.definition}`).join(' ')

    expect(sectionsText).toContain('every 11 moves (up to 4 stored)')
    expect(sectionsText).toContain('5x5 square')
    expect(sectionsText).toContain('line of 6 squares (6x1)')
    expect(sectionsText).toContain('every 8 of your moves')
    expect(sectionsText).toContain('4-square strike')

    expect(factsText).toContain('Every 8 moves (4-square line)')
    expect(factsText).toContain('Every 11 moves')
    expect(factsText).toContain('Up to 4 charges')

    expect(glossaryText).toContain('4-square line every 8 moves')
    expect(glossaryText).toContain('5x5 special attack')
    expect(glossaryText).toContain('6-square line special attack')

    expect(NEWCOMER_PICTURE_ALT.thumper).toContain('5x5')
    expect(NEWCOMER_PICTURE_ALT.lasgun).toContain('6x1')
    expect(NEWCOMER_PICTURE_ALT.sandworms).toContain('4 glowing warning squares')

    expect(sectionsText).not.toMatch(/\b(7|3x3|9x1)\b/)
    expect(factsText).not.toMatch(/\b(7|2 charges)\b/)
  })
})
