import type { Browser, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

/** Copy for removed controls: the old Randomize button and the orientation toggle. */
const RETIRED = /Randomi[sz]e|Turn:|\bHorizontal\b|\bVertical\b|orientation/i
const TOGGLE = /Turn:|Horizontal|Vertical|orientation/i
const SHUFFLE_TIP = 'Press Shuffle to scatter the whole fleet clear of the boulders.'

async function checkHowToPlay(page: Page, width: number) {
  await page.goto('./')
  await page.getByRole('button', { name: 'How to Play' }).click()
  const modal = page.getByRole('dialog', { name: 'How to Play' })
  await expect(modal).toBeVisible()
  await expect(modal).not.toContainText(RETIRED)
  await modal.getByRole('button', { name: 'Step 2: Place your ships' }).click()
  const place = modal.locator('[data-step="place"]')
  await expect(place).toContainText('Ships cannot sit on a boulder.')
  await expect(place).toContainText('Click a placed ship, or press R, to rotate it.')
  await expect(place).toContainText('tap again to rotate.')
  await expect(place).toContainText(SHUFFLE_TIP)
  await modal.getByRole('button', { name: 'Step 4: Fire at the enemy board' }).click()
  await expect(modal.getByRole('heading', { name: 'Boulders' })).toBeVisible()
  const fire = modal.locator('[data-step="fire"]')
  await expect(fire).toContainText('boulders, in the same cells on both boards.')
  await expect(fire).toContainText('A shot that lands on a boulder is wasted')
  const box = await modal.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(width)
  await page.getByRole('button', { name: 'Close' }).click()
}

async function gotoPlacement(page: Page) {
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()
}

async function checkNoToggle(page: Page) {
  await expect(page.getByRole('button', { name: TOGGLE })).toHaveCount(0)
  await expect(page.locator('.placement')).not.toContainText(/Turn:|\bHorizontal\b|\bVertical\b/i)
}

test('desktop: How to Play, guide and hint describe click-or-R and Shuffle, with no toggle', async ({
  page,
}) => {
  await checkHowToPlay(page, 1280)
  await gotoPlacement(page)
  await checkNoToggle(page)

  const guide = page.locator('.placement-guide')
  await expect(guide).toHaveAttribute('data-input-mode', 'pointer')
  await expect(guide).toContainText('Click it or press R to rotate.')
  await expect(guide).toContainText(SHUFFLE_TIP)
  await expect(guide).not.toContainText(RETIRED)

  const hint = page.locator('.controls-hint')
  await expect(hint).toContainText('Click a ship, or press R, to rotate it.')
  await expect(hint).toContainText(SHUFFLE_TIP)
  await expect(hint).not.toContainText(RETIRED)
})

async function touchPage(browser: Browser) {
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
    isMobile: true,
  })
  return { context, page: await context.newPage() }
}

test('375px touch: How to Play, guide and hint use tap wording and Shuffle, with no toggle', async ({
  browser,
}) => {
  const { context, page } = await touchPage(browser)
  await checkHowToPlay(page, 375)
  await gotoPlacement(page)
  await checkNoToggle(page)

  const guide = page.locator('.placement-guide')
  await expect(guide).toHaveAttribute('data-input-mode', 'touch')
  await expect(guide).toContainText('Tap it again to rotate.')
  await expect(guide).not.toContainText(/\bclick\b|press R/i)
  await expect(guide).toContainText(SHUFFLE_TIP)
  await expect(guide).not.toContainText(RETIRED)

  const hint = page.locator('.controls-hint')
  await expect(hint).toHaveAttribute('data-input-mode', 'touch')
  await expect(hint).toContainText(SHUFFLE_TIP)
  await expect(hint).not.toContainText(RETIRED)

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  await context.close()
})
