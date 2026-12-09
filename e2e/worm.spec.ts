import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { MY_SHOT, showBattleLog, startBattle } from './helpers.ts'

const enemy = (page: Page) => page.locator('section[aria-label="Enemy dunes"]')
const layer = (page: Page) => page.getByTestId('worm-layer')
const yourTurn = (page: Page) =>
  expect(page.locator('.game__turn')).toContainText('Your turn', { timeout: 15_000 })
const myShots = async (page: Page) =>
  (await page.locator('.log__list li').allInnerTexts()).filter((l) => MY_SHOT.test(l))

/** Records every worm phase the layer shows, as "target:phase", so short phases are not missed. */
async function recordPhases(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { wormPhases: seen })
    new MutationObserver(() => {
      const el = document.querySelector('[data-testid="worm-layer"]')
      const now = el ? `${el.getAttribute('data-target')}:${el.getAttribute('data-phase')}` : null
      if (now && seen.at(-1) !== now) seen.push(now)
    }).observe(document, { subtree: true, childList: true, attributes: true })
  })
}
const phases = (page: Page) =>
  page.evaluate(() => (window as unknown as { wormPhases: string[] }).wormPhases)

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
  await expect(page.getByTestId('worm-sign')).toContainText(/Worm sign\s*near row \d+/i)
  await expect(page.locator('.log__list li').first()).toContainText(
    /^Worm sign near row \d+ on the enemy dunes/,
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
  await expect(layer(page)).toHaveAttribute('data-phase', 'approach', { timeout: 5_000 })
  await expect(layer(page).locator('.worm-ripple')).toHaveCount(3)
  // Input stays locked while the worm plays: a click on the enemy board is ignored.
  await enemy(page)
    .getByRole('button', { name: /, unknown$/ })
    .last()
    .click({ force: true })
  await expect(layer(page)).toHaveAttribute('data-phase', 'surface')
  await expect(page.getByTestId('worm')).toBeVisible()
  await expect(page.locator('.game__boards')).toHaveClass(/game__boards--quake/)
  await yourTurn(page)
  await expect(
    page.locator('.log__list li').filter({ hasText: /^The worm strikes the enemy fleet: / }),
  ).toHaveText([/^The worm strikes the enemy fleet: (no cells|\d+ cells?) hit\./])
  expect((await myShots(page)).length).toBe(before + 1)
  await expect(enemy(page).locator('.cell--worm')).toHaveCount(0)
  expect(await phases(page)).toEqual([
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
    page.locator('.log__list li').filter({ hasText: 'The worm strikes your fleet:' }),
  ).toHaveCount(1)
  await expect(page.getByTestId('worm-status')).toContainText('Your worm in 5 moves')
})

test('reduced motion: the worm is a short flash and ripple with no worm drawn or shake', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./')
  await startBattle(page)
  for (let i = 0; i < 4; i++) await fireAtUnknown(page)
  await yourTurn(page)
  await enemy(page)
    .getByRole('button', { name: /, unknown$/ })
    .first()
    .click()
  await expect(layer(page)).toHaveAttribute('data-reduced-motion', 'true')
  await expect(layer(page).locator('.worm-ring, .worm-sand')).not.toHaveCount(0)
  await expect(page.getByTestId('worm')).toHaveCount(0)
  await expect(page.locator('.game__boards--quake')).toHaveCount(0)
  const started = Date.now()
  await yourTurn(page)
  // Both teams' strikes, the AI's shot and its sign play out in well under the full animation.
  expect(Date.now() - started).toBeLessThan(4_000)
  await expect(page.locator('.log__list li').filter({ hasText: /^The worm strikes/ })).toHaveCount(
    2,
  )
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
