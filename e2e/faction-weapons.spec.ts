import { expect, test } from '@playwright/test'

const CARDS = [
  {
    faction: 'fremen',
    radio: /^Fremen\./,
    normal: 'Maula Pistol',
    special: 'Thumper Strike',
    area: 'Area: 3x3, damages the enemy only.',
    shape: '3x3',
  },
  {
    faction: 'harkonnen',
    radio: /^House Harkonnen\./,
    normal: 'Harkonnen Artillery',
    special: 'Lasgun Strike',
    area: 'Area: 9x1 line, damages the enemy only.',
    shape: '9x1',
  },
] as const

const NOTE = 'Earn a charge every 7 moves. Store up to 2.'

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`faction cards list both weapons and fit at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await page.getByRole('button', { name: 'Start Match' }).click()
    await page.getByRole('button', { name: 'Play vs AI' }).click()

    for (const c of CARDS) {
      const card = page.getByRole('radio', { name: c.radio })
      const normal = card.locator('.faction-weapon--normal')
      const special = card.locator('.faction-weapon--special')
      await expect(normal).toContainText(c.normal)
      await expect(normal).toContainText('Always available')
      await expect(normal.locator('.weapon-diagram')).toHaveAttribute('data-shape', '1x1')
      await expect(normal.locator('[data-struck]')).toHaveCount(1)
      await expect(special).toContainText(c.special)
      await expect(special).toContainText(c.area)
      await expect(special).toContainText(NOTE)
      await expect(special.locator('.weapon-diagram')).toHaveAttribute('data-shape', c.shape)
      await expect(special.locator('[data-struck]')).toHaveCount(9)
      await expect(card).toHaveAccessibleDescription(
        new RegExp(`Special weapon: ${c.special}\\. .*${NOTE}`),
      )

      for (const el of [normal, special]) {
        const box = await el.boundingBox()
        expect(box).not.toBeNull()
        expect(box!.x).toBeGreaterThanOrEqual(0)
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
      }
      // Special icons stay visible against their accent tile.
      const icon = special.locator('.weapon__icon')
      const [fg, bg] = await icon.evaluate((svg) => [
        getComputedStyle(svg).color,
        getComputedStyle(svg.parentElement!).backgroundColor,
      ])
      expect(fg).not.toBe(bg)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    )

    // Keyboard selection still works with the weapon panels inside the cards.
    await page.getByRole('radio', { name: /^Fremen\./ }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('radio', { name: /^House Harkonnen\./ })).toBeChecked()
    await expect(page.getByRole('radio', { name: /^House Harkonnen\./ })).toBeFocused()
  })
}
