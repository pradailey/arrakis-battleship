import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { waitForBattle } from './helpers.ts'

const ROCK = /, boulder, blocked/

const labels = (loc: Locator) =>
  loc.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
const coordsOf = async (loc: Locator) => (await labels(loc)).map((l) => l?.split(',')[0])

const placementGrid = (page: Page) => page.getByRole('grid', { name: /Place your ships/ })
const enemy = (page: Page) => page.locator('section[aria-label="Enemy dunes"]')
const own = (page: Page) => page.locator('section[aria-label="Your dunes"]')

test('placement shows 4-6 boulders that block ships, and Shuffle avoids them', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  const rocks = placementGrid(page).getByRole('button', { name: ROCK })
  const count = await rocks.count()
  expect(count).toBeGreaterThanOrEqual(4)
  expect(count).toBeLessThanOrEqual(6)
  const before = await coordsOf(rocks)

  await rocks.first().click()
  await expect(page.locator('.dock__message')).toHaveText('A boulder blocks that spot.')
  await expect(page.locator('.dock__check')).toHaveCount(0)

  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: 'Shuffle' }).click()
    expect(await coordsOf(rocks)).toEqual(before)
  }
  await expect(page.locator('.dock__check')).toHaveCount(5)
})

test('both boards show the placement boulders; a rock shot is wasted and cannot repeat', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  const placed = await coordsOf(placementGrid(page).getByRole('button', { name: ROCK }))
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)

  expect(await coordsOf(enemy(page).getByRole('button', { name: ROCK }))).toEqual(placed)
  expect(await coordsOf(own(page).getByRole('button', { name: ROCK }))).toEqual(placed)

  const target = enemy(page).getByRole('button', { name: `${placed[0]}, boulder, blocked` })
  await target.click()
  await expect(page.locator('.log__list li').last()).toHaveText(
    `You fire at ${placed[0]}. Shot struck a boulder: shot wasted.`,
  )
  await expect(page.locator('.game__turn')).toContainText('Your turn')
  const wasted = enemy(page).getByRole('button', {
    name: `${placed[0]}, boulder, blocked, shot wasted`,
  })
  await expect(wasted).toHaveAttribute('aria-disabled', 'true')
  await wasted.click({ force: true })
  await page.waitForTimeout(300)
  const logs = await page.locator('.log__list li').allInnerTexts()
  expect(logs.filter((l) => l.startsWith('You fire'))).toHaveLength(1)
})

async function expectAiAvoidsBoulders(page: Page, url: string) {
  await page.goto(url)
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  const rocks = new Set(await coordsOf(placementGrid(page).getByRole('button', { name: ROCK })))
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)
  // Sandworms also strike enemy ships, so pick each target from the live board: a cell fixed in
  // advance may already be swallowed (disabled) by the time the test reaches it.
  const untouched = enemy(page).getByRole('button', { name: /, unknown$/ })
  for (let i = 0; i < 12; i++) {
    await expect(page.locator('.game__turn')).toContainText('Your turn')
    await untouched.nth((i * 7) % (await untouched.count())).click()
  }
  await expect(page.locator('.game__turn')).toContainText('Your turn')
  const aiShots = (await page.locator('.log__list li').allInnerTexts())
    .filter((l) => l.startsWith('Enemy fires at '))
    .map((l) => l.slice('Enemy fires at '.length).split(/[:.]/)[0])
  expect(aiShots.length).toBeGreaterThanOrEqual(12)
  expect(aiShots.filter((c) => rocks.has(c))).toEqual([])
  expect(await labels(own(page).getByRole('button', { name: ROCK }))).not.toContainEqual(
    expect.stringContaining('wasted'),
  )
}

test('the AI never fires at a boulder on your dunes', async ({ page }) => {
  // 12 full rounds include 24 projectile flights + impacts.
  test.setTimeout(60_000)
  await expectAiAvoidsBoulders(page, './')
})

// Seed 42: the round-5 sandworm swallows the enemy ship cell I5 before round 7 fires there.
test('the boulder check keeps firing when a sandworm has already struck a cell', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await expectAiAvoidsBoulders(page, './?seed=42')
})

test('boulders are visible tiles and tappable on a 375px phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)
  const rock = enemy(page).getByRole('button', { name: ROCK }).first()
  await expect(rock.locator('svg.marker--rock')).toBeVisible()
  const box = await rock.boundingBox()
  expect(box && box.width).toBeGreaterThanOrEqual(24)
  await rock.click()
  await expect(page.locator('.log__list li').last()).toContainText('Shot struck a boulder')
})

test('boulder tiles show the red blocked preview and the aim outline', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await page.locator('.dock__ship[data-ship-id="sandcrawler"]').click()
  const rock = placementGrid(page).getByRole('button', { name: ROCK }).first()
  const plain = await rock.evaluate((el) => getComputedStyle(el).boxShadow)
  await rock.hover()
  await expect(rock).toHaveClass(/cell--preview-bad/)
  const bad = await rock.evaluate((el) => getComputedStyle(el).boxShadow)
  expect(bad).not.toBe(plain)
  expect(bad).toMatch(/0px 0px 0px 3px inset/)

  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)
  const target = enemy(page).getByRole('button', { name: ROCK }).first()
  const idle = await target.evaluate((el) => getComputedStyle(el).boxShadow)
  await target.hover()
  const aimed = await target.evaluate((el) => getComputedStyle(el).boxShadow)
  expect(aimed).not.toBe(idle)
  expect(aimed).toMatch(/0px 0px 0px 2px inset/)
})
