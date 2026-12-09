import { expect, test } from '@playwright/test'
import { startBattle } from './helpers.ts'

const FACTION_KEY = 'arrakis-battleship:faction'

test('faction select supports keyboard, Back navigation, persistence, and corruption fallback', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()

  const fremen = page.getByRole('radio', { name: /^Fremen\./ })
  const harkonnen = page.getByRole('radio', { name: /^House Harkonnen\./ })

  await expect(fremen).toBeChecked()
  await expect(harkonnen).not.toBeChecked()

  // Arrow key switches selection and persists it
  await fremen.focus()
  await page.keyboard.press('ArrowRight')
  await expect(harkonnen).toBeChecked()
  await expect(page.locator('.faction-select__matchup')).toContainText(
    'Your fleet: House Harkonnen',
  )
  await expect(page.locator('.faction-select__matchup')).toContainText('Enemy fleet: Fremen')

  // Enter continues to placement; Back from placement returns to faction select
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()
  await expect(page.locator('.placement')).toHaveAttribute('data-faction', 'harkonnen')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { name: 'Choose your faction' })).toBeVisible()
  await expect(harkonnen).toBeChecked()

  // Reload remembers Harkonnen
  await page.reload()
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await expect(harkonnen).toBeChecked()

  // Corrupted storage falls back to Fremen
  await page.evaluate((k) => localStorage.setItem(k, '{not-valid-faction'), FACTION_KEY)
  await page.reload()
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await expect(fremen).toBeChecked()

  // Neither faction card clips keyboard focus outlines
  await expect(harkonnen).toHaveCSS('clip-path', 'none')
  await expect(fremen).toHaveCSS('clip-path', 'none')
})

test('themes and labels apply to the right boards for both factions', async ({ page }) => {
  await page.goto('./')
  await startBattle(page, 'Fremen')

  await expect(page.locator('.game')).toHaveAttribute('data-faction', 'fremen')
  await expect(page.locator('.board--own')).toHaveAttribute('data-faction', 'fremen')
  await expect(page.locator('.board--enemy')).toHaveAttribute('data-faction', 'harkonnen')
  await expect(page.locator('.board--own h3')).toContainText('Your fleet: Fremen')
  await expect(page.locator('.board--enemy h3')).toContainText('Enemy fleet: House Harkonnen')

  // Board headers keep a backing surface for contrast against the desert dunes
  const ownBg = await page
    .locator('.board--own h3')
    .evaluate((el) => getComputedStyle(el).backgroundColor)
  const enemyBg = await page
    .locator('.board--enemy h3')
    .evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(ownBg).not.toBe('rgba(0, 0, 0, 0)')
  expect(enemyBg).not.toBe('rgba(0, 0, 0, 0)')

  await page.getByRole('button', { name: 'Main menu' }).click()
  await startBattle(page, 'House Harkonnen')

  await expect(page.locator('.game')).toHaveAttribute('data-faction', 'harkonnen')
  await expect(page.locator('.board--own')).toHaveAttribute('data-faction', 'harkonnen')
  await expect(page.locator('.board--enemy')).toHaveAttribute('data-faction', 'fremen')
  await expect(page.locator('.board--own h3')).toContainText('Your fleet: House Harkonnen')
  await expect(page.locator('.board--enemy h3')).toContainText('Enemy fleet: Fremen')
})

test('an unselected faction card has the same dim border for both factions (BUG-F17-3)', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  const card = (name: RegExp) => page.getByRole('radio', { name })
  const border = (name: RegExp) => card(name).evaluate((el) => getComputedStyle(el).borderTopColor)
  const fremen = /^Fremen\./
  const harkonnen = /^House Harkonnen\./
  // Read the settled colours, not a frame of the 0.15 s border transition.
  await page.addStyleTag({ content: '.faction-card { transition: none !important; }' })
  await page.mouse.move(0, 0)

  await card(harkonnen).click()
  await page.mouse.move(0, 0)
  await expect(card(harkonnen)).toBeChecked()
  const fremenIdle = await border(fremen)
  const harkonnenPicked = await border(harkonnen)

  await card(fremen).click()
  await page.mouse.move(0, 0)
  await expect(card(fremen)).toBeChecked()
  const harkonnenIdle = await border(harkonnen)
  const fremenPicked = await border(fremen)

  expect(fremenIdle).toBe(harkonnenIdle)
  expect(fremenIdle).not.toBe(fremenPicked)
  expect(harkonnenIdle).not.toBe(harkonnenPicked)
})
