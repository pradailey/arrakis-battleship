import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { audioCounters, instrumentAudio, showBattleLog } from './helpers.ts'

const SIZES = [5, 4, 3, 3, 2]

async function gotoPlacement(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()
}

const grid = (page: Page) => page.getByRole('grid', { name: /Place your ships/ })
const cellAt = (page: Page, r: number, c: number) =>
  grid(page).locator('.grid__row').nth(r).locator('button.cell').nth(c)
const startButton = (page: Page) => page.getByRole('button', { name: 'Start Battle' })
const hint = (page: Page) => page.locator('.dock__start-hint')

/** Places the next selected ship in the first horizontal span with `size` clear cells. */
async function placeNextShip(page: Page, size: number) {
  const labels = await grid(page)
    .locator('button.cell')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? ''))
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c <= 10 - size; c++) {
      if (labels.slice(r * 10 + c, r * 10 + c + size).every((l) => l.includes('empty sand'))) {
        await cellAt(page, r, c).click()
        return
      }
    }
  }
  throw new Error(`no clear span for a ship of ${size}`)
}

/** Coordinates and ship names of every ship cell on a board, e.g. "B3 Carryall". */
async function shipCells(page: Page, scope: 'placement' | 'battle') {
  const board =
    scope === 'placement' ? grid(page) : page.locator('section[aria-label="Your dunes"]')
  const labels = await board
    .locator('button.cell.cell--ship')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? ''))
  return labels.map((l) => l.replace(/^(\w+\d+), ([A-Za-z ]+?)(?:[.,].*)?$/, '$1 $2')).sort()
}

const battleStatus = (page: Page) => page.locator('.game__status')

test.beforeEach(async ({ page }) => {
  await instrumentAudio(page)
  await showBattleLog(page)
})

test('Start Battle stays disabled with a ships-left count until the fleet is complete', async ({
  page,
}) => {
  await gotoPlacement(page)
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(startButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(hint(page)).toHaveText('5 ships left to place.')

  // aria-disabled keeps the button focusable, so force past Playwright's enabled check.
  await startButton(page).click({ force: true })
  await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()
  await expect(page.locator('.dock__message')).toHaveText('Place 5 more ships first.')

  for (const [i, size] of SIZES.entries()) {
    await placeNextShip(page, size)
    const left = SIZES.length - i - 1
    if (left > 0) {
      await expect(hint(page)).toHaveText(`${left} ${left === 1 ? 'ship' : 'ships'} left to place.`)
      await expect(startButton(page)).toHaveAttribute('aria-disabled', 'true')
    }
  }
  await expect(startButton(page)).toHaveAttribute('aria-disabled', 'false')
  await expect(hint(page)).toContainText('ready')
  await expect(startButton(page)).toHaveAttribute(
    'aria-describedby',
    (await hint(page).getAttribute('id'))!,
  )
})

test('placing the last ship does not start the match; only the click does', async ({ page }) => {
  await gotoPlacement(page)
  await page.getByRole('button', { name: 'Clear' }).click()
  for (const size of SIZES) await placeNextShip(page, size)
  await page.waitForTimeout(1000)
  await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()
  await expect(battleStatus(page)).toHaveCount(0)

  // The fleet can still be moved or reshuffled while waiting.
  const before = await shipCells(page, 'placement')
  await page.getByRole('button', { name: 'Shuffle fleet' }).click()
  await expect.poll(() => shipCells(page, 'placement')).not.toEqual(before)
  await expect(startButton(page)).toHaveAttribute('aria-disabled', 'false')
  const fleet = await shipCells(page, 'placement')

  const sounds = (await audioCounters(page)).starts
  await startButton(page).click()
  await expect(startButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(hint(page)).toContainText('Starting the battle')
  expect((await audioCounters(page)).starts).toBeGreaterThan(sounds)
  await expect(battleStatus(page)).toContainText('Round 1')
  await expect(page.locator('.game__turn')).toContainText('Your turn.')
  expect(await shipCells(page, 'battle')).toEqual(fleet)
})

test('a double-click starts one match and fires no shot', async ({ page }) => {
  await gotoPlacement(page)
  await page.getByRole('button', { name: 'Shuffle fleet' }).click()
  await startButton(page).dblclick()
  await expect(battleStatus(page)).toContainText('Round 1')
  await page.waitForTimeout(600)
  await expect(page.locator('.log__list li')).toHaveCount(0)
  await expect(page.locator('.game__turn')).toContainText('Your turn.')
  await expect(page.locator('section[aria-label="Enemy dunes"] .cell--miss')).toHaveCount(0)
})

test('once started, placement is locked: Shuffle, rotate and Back are ignored', async ({
  page,
}) => {
  await gotoPlacement(page)
  await page.getByRole('button', { name: 'Shuffle fleet' }).click()
  const fleet = await shipCells(page, 'placement')
  await startButton(page).click()
  await page
    .getByRole('button', { name: 'Shuffle fleet' })
    .click({ timeout: 300 })
    .catch(() => {})
  await page.keyboard.press('r')
  await page
    .getByRole('button', { name: 'Back' })
    .click({ timeout: 300 })
    .catch(() => {})
  await expect(battleStatus(page)).toContainText('Round 1')
  expect(await shipCells(page, 'battle')).toEqual(fleet)
})

test('keyboard: Enter on the disabled button does nothing, then starts once the fleet is ready', async ({
  page,
}) => {
  await gotoPlacement(page)
  await page.getByRole('button', { name: 'Clear' }).click()
  await startButton(page).focus()
  await expect(startButton(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()
  await expect(page.locator('.dock__message')).toHaveText('Place 5 more ships first.')

  await page.getByRole('button', { name: 'Shuffle fleet' }).focus()
  await page.keyboard.press('Enter')
  await expect(hint(page)).toContainText('ready')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(startButton(page)).toBeFocused()
  // Holding Enter sends repeated key presses; only the first may count.
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(battleStatus(page)).toContainText('Round 1')
  await page.waitForTimeout(600)
  await expect(page.locator('.log__list li')).toHaveCount(0)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })

  test('the button and hint fit a 375px screen and a tap starts the battle', async ({ page }) => {
    await gotoPlacement(page)
    await page.getByRole('button', { name: 'Clear' }).click()
    await startButton(page).scrollIntoViewIfNeeded()
    await expect(hint(page)).toBeVisible()
    await expect(hint(page)).toHaveText('5 ships left to place.')
    const box = (await startButton(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(375)
    expect(box.height).toBeGreaterThanOrEqual(44)

    await startButton(page).tap({ force: true })
    await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()

    await page.getByRole('button', { name: 'Shuffle fleet' }).tap()
    await expect(hint(page)).toContainText('ready')
    await startButton(page).tap()
    await startButton(page)
      .tap({ timeout: 300 })
      .catch(() => {})
    await expect(battleStatus(page)).toContainText('Round 1')
    await page.waitForTimeout(600)
    await expect(page.locator('.log__list li')).toHaveCount(0)
  })
})
