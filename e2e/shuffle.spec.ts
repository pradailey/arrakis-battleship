import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { audioCounters, instrumentAudio } from './helpers.ts'

const SHIP_CELL = /Activate to rotate$/
// Joined boulder cells add "joined with ..." after the base label.
const ROCK = /, boulder, blocked/

const grid = (page: Page) => page.getByRole('grid', { name: /Place your ships/ })
const shuffleButton = (page: Page) => page.getByRole('button', { name: 'Shuffle fleet' })

async function gotoPlacement(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()
}

/** Ship cells as "A1, Sandcrawler" strings, sorted, so two layouts can be compared. */
const layout = async (page: Page) =>
  (
    await grid(page)
      .getByRole('button', { name: SHIP_CELL })
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))
  )
    .map((l) => l.replace('. Activate to rotate', ''))
    .sort()

const rockCoords = async (page: Page) =>
  (
    await grid(page)
      .getByRole('button', { name: ROCK })
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))
  ).map((l) => l.split(',')[0])

const FLEET_CELLS = 5 + 4 + 3 + 3 + 2

async function expectFullFleet(page: Page) {
  const cells = await layout(page)
  expect(cells).toHaveLength(FLEET_CELLS)
  const rocks = new Set(await rockCoords(page))
  expect(cells.map((c) => c.split(',')[0]).filter((c) => rocks.has(c))).toEqual([])
  await expect(page.locator('.dock__check')).toHaveCount(5)
}

test('Shuffle has an accessible name and replaces Randomize', async ({ page }) => {
  await gotoPlacement(page)
  await expect(shuffleButton(page)).toHaveText('Shuffle')
  await expect(page.getByRole('button', { name: 'Randomize' })).toHaveCount(0)
})

test('each Shuffle places the whole fleet in a new layout clear of boulders', async ({ page }) => {
  await gotoPlacement(page)
  let previous: string[] = []
  for (let i = 0; i < 8; i++) {
    await shuffleButton(page).click()
    await expectFullFleet(page)
    const next = await layout(page)
    expect(next).not.toEqual(previous)
    previous = next
  }
  await expect(page.locator('.dock__message')).toContainText('Fleet shuffled.')
})

test('Shuffle after manual placement resets the whole fleet', async ({ page }) => {
  await gotoPlacement(page)
  const empty = grid(page).getByRole('button', { name: /, empty sand$/ })
  // The Ornithopter (2 cells) fits in many places; select it and drop it on the first fitting cell.
  await page
    .getByRole('button', { name: /Ornithopter/ })
    .first()
    .click()
  for (let i = 0; i < 20 && (await page.locator('.dock__check').count()) === 0; i++) {
    await empty.nth(i).click()
  }
  await expect(page.locator('.dock__check')).toHaveCount(1)
  await shuffleButton(page).click()
  await expectFullFleet(page)
  await expect(page.getByRole('button', { name: 'Start Battle' })).toHaveAttribute(
    'aria-disabled',
    'false',
  )
})

test('Shuffle works from the keyboard with Enter and Space and plays a click', async ({ page }) => {
  await instrumentAudio(page)
  await gotoPlacement(page)
  await shuffleButton(page).focus()
  await page.keyboard.press('Enter')
  await expectFullFleet(page)
  const first = await layout(page)
  const starts = (await audioCounters(page)).starts
  await page.keyboard.press('Space')
  await expect.poll(async () => (await audioCounters(page)).starts).toBeGreaterThan(starts)
  await expectFullFleet(page)
  expect(await layout(page)).not.toEqual(first)
  await expect(shuffleButton(page)).toBeFocused()
})

test('Shuffle is visible and tappable on a 375 px phone', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
  })
  const page = await context.newPage()
  await gotoPlacement(page)
  const button = shuffleButton(page)
  await button.scrollIntoViewIfNeeded()
  const box = await button.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(375)
  expect(box!.height).toBeGreaterThanOrEqual(24)
  await button.tap()
  await expectFullFleet(page)
  const first = await layout(page)
  await button.tap()
  await expectFullFleet(page)
  expect(await layout(page)).not.toEqual(first)
  await context.close()
})
