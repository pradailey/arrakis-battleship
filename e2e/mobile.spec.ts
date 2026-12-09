import { expect, test } from '@playwright/test'
import { myShotAt, showBattleLog, startBattle, waitForBattle } from './helpers.ts'

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 375, height: 667 },
  { width: 414, height: 896 },
]

async function expectInsideViewport(page: import('@playwright/test').Page, selector: string) {
  const width = await page.evaluate(() => document.documentElement.clientWidth)
  expect(await page.locator(selector).count(), `${selector} matches nothing`).toBeGreaterThan(0)
  for (const box of await page.locator(selector).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right }
    }),
  )) {
    expect(box.left, `${selector} left edge`).toBeGreaterThanOrEqual(0)
    expect(box.right, `${selector} right edge`).toBeLessThanOrEqual(width)
  }
}

for (const viewport of VIEWPORTS) {
  test(`boards and header fit a ${viewport.width}px wide screen`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await page.getByRole('button', { name: 'Start Match' }).click()
    await page.getByRole('button', { name: 'Play vs AI' }).click()
    await expectInsideViewport(page, '.faction-card')
    await expectInsideViewport(page, '.faction-select__footer')
    await page.getByRole('button', { name: 'Continue to Deployment' }).click()
    await expectInsideViewport(page, '.grid-wrap')
    await page.getByRole('button', { name: 'Shuffle' }).click()
    await page.getByRole('button', { name: 'Start Battle' }).click()
    await waitForBattle(page)
    await expectInsideViewport(page, '.grid-wrap')
    await expectInsideViewport(page, '.game__header > *')
    await expectInsideViewport(page, '.board h3 small')
  })
}

test('a tap on an enemy cell fires a shot on a phone', async ({ page }) => {
  await showBattleLog(page)
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('./')
  await startBattle(page)
  await page.locator('section[aria-label="Enemy dunes"] button').nth(99).click()
  await expect(page.locator('.log__list li').last()).toContainText(myShotAt('J10'))
})

for (const width of [320, 375, 600, 1280]) {
  test(`in-game settings panel is fully on screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('./')
    await startBattle(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    await expectInsideViewport(page, '#header-volume')
    await expect(page.getByRole('slider', { name: 'Music volume' })).toBeInViewport({ ratio: 1 })
  })
}

test('the viewport check fails when its selector matches nothing', async ({ page }) => {
  await page.goto('./')
  await expect(expectInsideViewport(page, '.no-such-element')).rejects.toThrow()
})
