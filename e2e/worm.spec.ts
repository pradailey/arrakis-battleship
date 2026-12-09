import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { MY_SHOT, showBattleLog, startBattle } from './helpers.ts'

const enemy = (page: Page) => page.locator('section[aria-label="Enemy dunes"]')
const layer = (page: Page) => page.getByTestId('worm-layer')
const yourTurn = (page: Page) =>
  expect(page.locator('.game__turn')).toContainText('Your turn', { timeout: 15_000 })
const myShots = async (page: Page) =>
  (await page.locator('.log__list li').allInnerTexts()).filter((l) => MY_SHOT.test(l))

/**
 * Records every worm phase the layer shows, as "target:phase", plus what each phase drew (ripples,
 * the worm, the quake), so phases shorter than Playwright's polling interval are not missed.
 */
type Drawn = { ripples: number; rings: number; worm: boolean; quake: boolean; reduced: boolean }

type PhaseMark = { phase: string; t: number }

async function recordPhases(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = []
    const marks: PhaseMark[] = []
    const drawn: Record<string, Drawn> = {}
    Object.assign(window, { wormPhases: seen, wormMarks: marks, wormDrawn: drawn })
    let last: string | null = null
    new MutationObserver(() => {
      const el = document.querySelector('[data-testid="worm-layer"]')
      const now = el ? `${el.getAttribute('data-target')}:${el.getAttribute('data-phase')}` : null
      if (now !== last) {
        marks.push({ phase: now ?? 'idle', t: performance.now() })
        last = now
      }
      if (!el || !now) return
      if (seen.at(-1) !== now) seen.push(now)
      const d = (drawn[now] ??= { ripples: 0, rings: 0, worm: false, quake: false, reduced: false })
      d.ripples = Math.max(d.ripples, el.querySelectorAll('.worm-ripple').length)
      d.rings = Math.max(d.rings, el.querySelectorAll('.worm-ring, .worm-sand').length)
      d.reduced ||= el.getAttribute('data-reduced-motion') === 'true'
      d.worm ||= !!el.querySelector('[data-testid="worm"]')
      d.quake ||= !!document.querySelector('.game__boards--quake')
    }).observe(document, { subtree: true, childList: true, attributes: true })
  })
}
const phases = (page: Page) =>
  page.evaluate(() => (window as unknown as { wormPhases: string[] }).wormPhases)
const phaseMarks = (page: Page) =>
  page.evaluate(() => (window as unknown as { wormMarks: PhaseMark[] }).wormMarks)
const drawn = (page: Page, phase: string) =>
  page.evaluate(
    (p) => (window as unknown as { wormDrawn: Record<string, Drawn> }).wormDrawn[p],
    phase,
  )
const phaseSeen = (page: Page, phase: string) =>
  page.waitForFunction(
    (p) => (window as unknown as { wormPhases: string[] }).wormPhases.includes(p),
    phase,
    { timeout: 10_000 },
  )

/** Fires at a cell nobody has struck yet, picked from the live board. */
async function fireAtUnknown(page: Page) {
  await yourTurn(page)
  await enemy(page)
    .getByRole('button', { name: /, unknown$/ })
    .first()
    .click()
}

// These tests read the battle log, which is off by default.
test.beforeEach(async ({ page }) => {
  await showBattleLog(page)
})

test('your 4th move calls worm sign on the enemy dunes, and your 5th sends the worm across it', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await recordPhases(page)
  await page.goto('./')
  await startBattle(page)
  for (let i = 0; i < 3; i++) await fireAtUnknown(page)
  await expect(page.getByTestId('worm-status')).toContainText('Your worm in 2 moves')

  await fireAtUnknown(page)
  await expect(layer(page)).toHaveAttribute('data-phase', 'sign')
  await expect(page.getByTestId('worm-status')).toHaveText('Worm sign on the enemy dunes!')
  await expect(layer(page)).toHaveAttribute('data-target', 'ai')
  await expect(page.getByTestId('worm-sign')).toContainText(
    /Worm sign\s*near (row \d+|column [A-J])/i,
  )
  await expect(page.locator('.log__list li').first()).toContainText(
    /^Worm sign near (row \d+|column [A-J]) on the enemy dunes/,
  )
  await expect(enemy(page).locator('.cell--worm')).toHaveCount(3)

  // The AI's own 4th move calls a sign on your dunes, then your turn comes back.
  await yourTurn(page)
  await expect(page.locator('section[aria-label="Your dunes"] .cell--worm')).toHaveCount(3)

  const before = (await myShots(page)).length
  await enemy(page)
    .getByRole('button', { name: /, unknown$/ })
    .first()
    .click()
  // The approach lasts under a second, so its ripples are read from the in-page recorder rather
  // than by polling (BUG-F16-04).
  await phaseSeen(page, 'ai:approach')
  // Input stays locked while the worm plays: a click on the enemy board is ignored.
  await enemy(page)
    .getByRole('button', { name: /, unknown$/ })
    .last()
    .click({ force: true })
  await phaseSeen(page, 'ai:surface')
  await yourTurn(page)
  expect(await drawn(page, 'ai:approach')).toMatchObject({ ripples: 3, worm: false })
  expect(await drawn(page, 'ai:surface')).toMatchObject({ worm: true, quake: true })
  await expect(
    page.locator('.log__list li').filter({ hasText: /^The worm sweeps .* on the enemy dunes: / }),
  ).toHaveText([
    /^The worm sweeps (row \d+|column [A-J]) on the enemy dunes: \d+ hits?, \d+ empty\./,
  ])
  expect((await myShots(page)).length).toBe(before + 1)
  await expect(enemy(page).locator('.cell--worm')).toHaveCount(0)
  // A strike that sinks a ship adds a 'sinking' phase right after its submerge; whether it does
  // depends on where the fleets lie, so the order is checked without it.
  const seq = await phases(page)
  seq.forEach((p, i) => {
    if (p.endsWith(':sinking')) expect(seq[i - 1]).toBe(p.replace(':sinking', ':submerge'))
  })
  expect(seq.filter((p) => !p.endsWith(':sinking'))).toEqual([
    'ai:sign',
    'player:sign',
    'ai:approach',
    'ai:surface',
    'ai:submerge',
    'player:approach',
    'player:surface',
    'player:submerge',
  ])
  await expect(
    page.locator('.log__list li').filter({ hasText: /^The worm sweeps .* on your dunes: / }),
  ).toHaveCount(1)
  await expect(page.getByTestId('worm-status')).toContainText('Your worm in 5 moves')
})

test('reduced motion: the worm is a short flash and ripple with no worm drawn or shake', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await recordPhases(page)
  await page.goto('./')
  await startBattle(page)
  for (let i = 0; i < 4; i++) await fireAtUnknown(page)
  await yourTurn(page)
  await enemy(page)
    .getByRole('button', { name: /, unknown$/ })
    .first()
    .click()
  // Each reduced phase is shorter than Playwright's polling, so read what the recorder saw.
  await phaseSeen(page, 'ai:approach')
  await yourTurn(page)
  const strike = (await phases(page)).filter((p) => p.startsWith('ai:'))
  for (const p of strike) {
    expect(await drawn(page, p), p).toMatchObject({ reduced: true, worm: false, quake: false })
  }
  expect(
    Math.max(...(await Promise.all(strike.map(async (p) => (await drawn(page, p))!.rings)))),
  ).toBeGreaterThan(0)
  // Measure the reduced-motion strike in-page from approach to submerge end (excluding any
  // 1600 ms sink-sound gap or Playwright polling backoff): full motion is 2500 ms, reduced ~750 ms.
  const marks = await phaseMarks(page)
  const approachIdx = marks.findIndex((m) => m.phase === 'ai:approach')
  const submergeIdx = marks.findIndex((m, i) => i > approachIdx && m.phase === 'ai:submerge')
  const afterSubmerge = marks[submergeIdx + 1]
  expect(approachIdx).toBeGreaterThanOrEqual(0)
  expect(submergeIdx).toBeGreaterThan(approachIdx)
  expect(afterSubmerge).toBeDefined()
  expect(afterSubmerge!.t - marks[approachIdx]!.t).toBeLessThan(2_000)
  await expect(page.locator('.log__list li').filter({ hasText: /^The worm sweeps/ })).toHaveCount(2)
})

test('on a 390px phone the worm on your dunes is scrolled into view, then the page scrolls back', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await startBattle(page)
  for (let i = 0; i < 4; i++) await fireAtUnknown(page)
  await expect(layer(page)).toHaveAttribute('data-target', 'player', { timeout: 10_000 })
  await expect(page.getByTestId('worm-sign')).toBeInViewport()
  await yourTurn(page)
  await expect(enemy(page).locator('[role="grid"]')).toBeInViewport({ ratio: 0.5 })
})
