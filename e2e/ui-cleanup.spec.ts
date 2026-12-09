import { expect, test } from '@playwright/test'
import { waitForBattle } from './helpers.ts'

const SHIP_APPEARANCE_TEXT = /Ships:|sun-worn|camouflaged|spiked gunmetal|dark steel/i

for (const viewport of [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test(`UI cleanup holds across faction select, placement, and battle at ${viewport.name} (${viewport.width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('./')
    await page.getByRole('button', { name: 'Start Match' }).click()
    await page.getByRole('button', { name: 'Play vs AI' }).click()
    await expect(page.getByRole('heading', { name: 'Choose your faction' })).toBeVisible()

    // Faction cards keep crest, name, one-line description and weapons, with no ship descriptions.
    const cards = page.locator('.faction-card')
    await expect(cards).toHaveCount(2)
    for (let i = 0; i < 2; i++) {
      const card = cards.nth(i)
      await expect(card.locator('.faction-card__crest')).toBeVisible()
      await expect(card.locator('.faction-card__name')).toBeVisible()
      await expect(card.locator('.faction-card__desc')).toBeVisible()
      await expect(card.locator('.faction-weapons')).toBeVisible()
      await expect(card.locator('.faction-card__ships')).toHaveCount(0)
      await expect(card).not.toContainText(SHIP_APPEARANCE_TEXT)
      const ariaLabel = await card.getAttribute('aria-label')
      expect(ariaLabel).not.toBeNull()
      expect(ariaLabel).not.toMatch(SHIP_APPEARANCE_TEXT)

      const box = await card.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    )

    // Placement screen: top controls hint stays, bottom-right controls box is absent.
    await page.getByRole('button', { name: 'Continue to Deployment' }).click()
    await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()

    await expect(page.locator('.controls-hint')).toHaveCount(0)
    await expect(page.locator('[aria-label="Placement controls"]')).toHaveCount(0)

    const guide = page.locator('.placement-guide')
    await expect(guide).toBeVisible()
    const guideBox = await guide.boundingBox()
    const bodyBox = await page.locator('.placement__body').boundingBox()
    expect(guideBox).not.toBeNull()
    expect(bodyBox).not.toBeNull()
    expect(guideBox!.y + guideBox!.height).toBeLessThanOrEqual(bodyBox!.y + 2)

    // No empty leftover container at the bottom of the dock.
    const lastDockChildClass = await page
      .locator('.dock > :last-child')
      .evaluate((el) => el.className)
    expect(lastDockChildClass).toContain('dock__start')

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    )

    // Battle screen: no bottom-right controls element; weapon bar and settings stay intact.
    await page.getByRole('button', { name: 'Shuffle' }).click()
    await page.getByRole('button', { name: 'Start Battle' }).click()
    await waitForBattle(page)

    await expect(page.locator('.controls-hint')).toHaveCount(0)
    await expect(page.locator('[aria-label="Placement controls"]')).toHaveCount(0)
    await expect(page.locator('[data-slot="weapon-bar"]')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible()

    const weaponBox = await page.locator('[data-slot="weapon-bar"]').boundingBox()
    expect(weaponBox).not.toBeNull()
    expect(weaponBox!.x).toBeGreaterThanOrEqual(0)
    expect(weaponBox!.x + weaponBox!.width).toBeLessThanOrEqual(viewport.width)

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    )
  })
}
