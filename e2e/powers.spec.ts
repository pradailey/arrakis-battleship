import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { showBattleLog, startBattle } from './helpers.ts'

const ENEMY = 'section[aria-label="Enemy dunes"]'
const OWN = 'section[aria-label="Your dunes"]'

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Weapons' })
const normal = (page: Page) => bar(page).locator('[data-weapon="maula"], [data-weapon="artillery"]')
const special = (page: Page) => bar(page).locator('[data-weapon="thumper"], [data-weapon="lasgun"]')
const tooltip = (page: Page) => page.getByTestId('weapon-tooltip')
const logItems = (page: Page) => page.locator('.log__list li')
const yourTurn = (page: Page) =>
  expect(page.locator('.game__turn strong')).toHaveText('Your turn.', { timeout: 20_000 })
const unknown = (page: Page) => page.locator(`${ENEMY} button[aria-label$=", unknown"]`)

/** Fires one normal shot and waits until it is the player's turn again (worm rounds included). */
async function shoot(page: Page, tap = false) {
  const before = await logItems(page).count()
  const cell = unknown(page).first()
  if (tap) await cell.tap()
  else await cell.click()
  await expect(logItems(page)).not.toHaveCount(before)
  await yourTurn(page)
}

// These tests read the battle log, which is off by default.
test.beforeEach(async ({ page }) => {
  await showBattleLog(page)
})

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 860 } })

  test('the special stays locked for 10 moves, then Thumper fires once and is spent', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./')
    await startBattle(page, 'Fremen')
    await expect(normal(page)).toContainText('Maula Pistol')
    await expect(special(page)).toContainText('Thumper Strike')
    await expect(normal(page)).toHaveAttribute('aria-pressed', 'true')

    // Locked: aria-disabled (still focusable, never the disabled attribute) and linked to its tooltip.
    await expect(special(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(special(page)).not.toHaveAttribute('disabled')
    const tipId = await special(page).getAttribute('aria-describedby')
    await expect(page.locator(`#${tipId}`)).toHaveText('Available in 10 moves')
    await expect(tooltip(page)).toBeHidden()
    await special(page).hover()
    await expect(tooltip(page)).toBeVisible()
    await page.mouse.move(0, 0)
    await special(page).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(special(page)).toBeFocused()
    await expect(tooltip(page)).toBeVisible()

    // A locked click or key 2 only shows the tooltip: no selection, no shot.
    // (Playwright treats aria-disabled as not enabled, so force the real click through.)
    await special(page).click({ force: true })
    await page.keyboard.press('Enter')
    await page.keyboard.press('2')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(logItems(page)).toHaveCount(0)
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(0)

    for (let move = 1; move <= 10; move++) {
      await shoot(page)
      if (move < 10) {
        const left = 10 - move
        await expect(tooltip(page)).toHaveText(`Available in ${left} move${left === 1 ? '' : 's'}`)
        await expect(special(page)).toHaveAttribute('aria-disabled', 'true')
      }
    }
    // Unlocked after exactly the 10th move.
    await expect(special(page)).not.toHaveAttribute('aria-disabled')
    await expect(special(page)).toHaveAttribute('data-state', 'ready')

    // Switching weapons is free, Escape and the normal weapon both cancel.
    const entries = await logItems(page).count()
    await page.keyboard.press('2')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'true')
    await page.locator(`${ENEMY} .cell`).nth(44).hover()
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(9)
    await expect(page.locator(`${OWN} .cell--aim`)).toHaveCount(9)
    // The aim controls fit inside the board column without widening it.
    const own = await page.locator(OWN).boundingBox()
    const slot = await page.locator('[data-slot="weapon-bar"]').boundingBox()
    expect(Math.abs((slot?.width ?? 0) - (own?.width ?? 0))).toBeLessThanOrEqual(1)
    await page.keyboard.press('Escape')
    await expect(normal(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(0)
    await special(page).click()
    await expect(special(page)).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('1')
    await expect(normal(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(logItems(page)).toHaveCount(entries)

    // Fire the Thumper with the mouse at a corner: the preview clips to 2x2.
    await page.keyboard.press('2')
    const corner = page.locator(`${ENEMY} .cell`).nth(99)
    await corner.hover()
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(4)
    await expect(corner).toHaveAttribute('aria-label', /in the Thumper Strike area/)
    await corner.click()
    // Input is locked until the animation ends.
    await expect(bar(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(logItems(page).filter({ hasText: 'Thumper planted at J10' })).toHaveCount(1)
    await yourTurn(page)
    await expect(normal(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(special(page)).toHaveAttribute('data-state', 'spent')
    await expect(tooltip(page)).toHaveText('Spent')
    await special(page).click({ force: true })
    await page.keyboard.press('2')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(tooltip(page)).toBeVisible()
  })

  test('keyboard: arrows aim the lasgun, R turns it and Enter fires', async ({ page }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./')
    await startBattle(page, 'House Harkonnen')
    await expect(normal(page)).toContainText('Harkonnen Artillery')
    await expect(special(page)).toContainText('Lasgun Strike')
    await expect(normal(page)).toHaveAttribute('aria-keyshortcuts', '1')
    await expect(special(page)).toHaveAttribute('aria-keyshortcuts', '2')
    for (let move = 1; move <= 10; move++) await shoot(page)

    await page.keyboard.press('2')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'true')
    await page.locator(`${ENEMY} .cell`).first().focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowRight')
    await expect(page.locator(`${ENEMY} .cell`).nth(11)).toBeFocused()
    // Row 2 from B2, shifted to stay on the board: A2 to I2.
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(9)
    await expect(page.locator(`${OWN} .cell--aim`)).toHaveCount(0)
    await page.keyboard.press('r')
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(9)
    await expect(bar(page).getByRole('button', { name: /Column/ })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(logItems(page).filter({ hasText: /^Lasgun beam sweeps column B/ })).toHaveCount(1)
    await yourTurn(page)
    await expect(special(page)).toHaveAttribute('data-state', 'spent')
  })
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('tap shows the locked tooltip; tap to aim, then a double-tapped Confirm fires once', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./')
    await startBattle(page, 'House Harkonnen')
    await special(page).tap({ force: true })
    await expect(tooltip(page)).toBeVisible()
    await expect(tooltip(page)).toHaveText('Available in 10 moves')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(logItems(page)).toHaveCount(0)

    for (let move = 1; move <= 10; move++) await shoot(page, true)
    // The unlocked tooltip is longer than the countdown; it must not push the page sideways.
    await expect(tooltip(page)).not.toHaveText(/Available/)
    const sideways = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
    expect(await sideways(), 'page scrolls sideways').toBeLessThanOrEqual(0)
    await special(page).tap()
    await expect(special(page)).toHaveAttribute('aria-pressed', 'true')
    const target = page.locator(`${ENEMY} .cell`).nth(55)
    await target.tap()
    // A tap only aims: nothing fires until Confirm.
    const confirm = bar(page).getByRole('button', { name: 'Confirm at F6' })
    await expect(confirm).toBeVisible()
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(9)
    await bar(page).getByRole('button', { name: /Row/ }).tap()
    await expect(bar(page).getByRole('button', { name: /Column/ })).toBeVisible()
    await confirm.dblclick()
    await yourTurn(page)
    await expect(logItems(page).filter({ hasText: /^Lasgun beam sweeps column F/ })).toHaveCount(1)
    await expect(special(page)).toHaveAttribute('data-state', 'spent')
  })
})
