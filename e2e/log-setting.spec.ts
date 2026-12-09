import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { MY_SHOT, startBattle } from './helpers.ts'

// Mid-match tests play several rounds, which CI runs far slower than a laptop.
test.describe.configure({ timeout: 90_000 })

const KEY = 'arrakis-battleship:settings'
const ENEMY = 'section[aria-label="Enemy dunes"]'
const LOG = 'section[aria-label="Battle log"]'

const logSwitch = (page: Page) => page.getByRole('switch', { name: 'Battle log' })
const announcer = (page: Page) => page.getByRole('log', { name: 'Battle events' })
const logList = (page: Page) => page.getByRole('log', { name: 'Battle log' })
const yourTurn = (page: Page) =>
  expect(page.locator('.game__turn strong')).toHaveText('Your turn.', { timeout: 20_000 })

async function openStartSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible()
}

/** Fires normal shots at unknown cells, waiting for the turn to come back each time. */
async function shoot(page: Page, shots: number) {
  for (let i = 0; i < shots; i++) {
    await yourTurn(page)
    await page.locator(`${ENEMY} button[aria-label$=", unknown"]`).first().click()
  }
  await yourTurn(page)
}

test('the battle log is off by default and its events still reach a hidden live region', async ({
  page,
}) => {
  await page.goto('./')
  await openStartSettings(page)
  await expect(logSwitch(page)).toHaveAttribute('aria-checked', 'false')
  await startBattle(page)
  await expect(page.locator(LOG)).toHaveCount(0)
  await expect(page.locator('.game')).toHaveAttribute('data-log', 'off')

  const live = announcer(page)
  await expect(live).toHaveAttribute('aria-live', 'polite')
  await expect(live).toHaveAttribute('aria-relevant', 'additions')
  // Visually hidden, yet in the accessibility tree.
  const size = await live.boundingBox()
  expect(size?.width ?? 0).toBeLessThanOrEqual(1)
  expect(size?.height ?? 0).toBeLessThanOrEqual(1)
  await expect(live.locator('p')).toHaveCount(0)

  await shoot(page, 1)
  const lines = await live.locator('p').allInnerTexts()
  expect(lines.filter((l) => MY_SHOT.test(l))).toHaveLength(1)
  // Oldest first, so each new line is appended: the player's shot comes before the reply.
  expect(lines[0]).toMatch(MY_SHOT)
})

test('the toggle on the start screen persists across reloads and shows the log in game', async ({
  page,
}) => {
  await page.goto('./')
  await openStartSettings(page)
  await logSwitch(page).click()
  await expect(logSwitch(page)).toHaveAttribute('aria-checked', 'true')
  expect(
    await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}'), KEY),
  ).toMatchObject({ battleLog: true })

  await page.reload()
  await openStartSettings(page)
  await expect(logSwitch(page)).toHaveAttribute('aria-checked', 'true')
  await startBattle(page)
  await expect(page.locator(LOG)).toBeVisible()
  await expect(page.locator('.game')).toHaveAttribute('data-log', 'on')
  await expect(announcer(page)).toHaveCount(0)

  // Off again from the in-game settings button; that also survives a reload.
  await page.getByRole('button', { name: 'Settings' }).click()
  await logSwitch(page).click()
  await expect(logSwitch(page)).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator(LOG)).toHaveCount(0)
  await expect(announcer(page)).toHaveCount(1)
  await page.reload()
  await openStartSettings(page)
  await expect(logSwitch(page)).toHaveAttribute('aria-checked', 'false')
})

for (const [name, stored] of [
  ['invalid JSON', '{"battleLog":true, nope'],
  ['a string', JSON.stringify({ battleLog: 'true', musicVolume: 20 })],
  ['a number', JSON.stringify({ battleLog: 1, musicVolume: 20 })],
  ['an array', '[true]'],
] as const) {
  test(`corrupted storage (${name}) falls back to the log off`, async ({ page }) => {
    await page.goto('./')
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, stored] as const)
    await page.reload()
    await openStartSettings(page)
    await expect(logSwitch(page)).toHaveAttribute('aria-checked', 'false')
    if (stored.includes('musicVolume')) {
      await expect(page.getByRole('slider', { name: 'Music volume' })).toHaveValue('20')
    }
    await startBattle(page)
    await expect(page.locator(LOG)).toHaveCount(0)
    await expect(announcer(page)).toHaveCount(1)
  })
}

for (const viewport of [
  { width: 1280, height: 860 },
  { width: 390, height: 844 },
]) {
  test(`turning the log on mid-match at ${viewport.width}px shows the whole history`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.goto('./')
    await startBattle(page)
    await shoot(page, 4)
    const heard = await announcer(page).locator('p').allInnerTexts()
    // Four shots each way at least, plus any worm lines.
    expect(heard.length).toBeGreaterThanOrEqual(8)

    const settings = page.getByRole('button', { name: 'Settings' })
    await settings.click()
    await logSwitch(page).click()
    await expect(page.locator(LOG)).toBeVisible()
    // Escape closes the panel, which floats over the enemy board, and returns focus.
    await page.keyboard.press('Escape')
    await expect(logSwitch(page)).toHaveCount(0)
    await expect(settings).toBeFocused()
    const toggle = page.getByRole('button', { name: /^Battle log/ })
    if (await toggle.count()) {
      await expect(toggle).toContainText(`${heard.length} entries`)
      await toggle.click()
    }
    // The visible log is newest first: the same lines in reverse.
    await expect(logList(page).locator('li')).toHaveText([...heard].reverse())

    // Logging carries on with the log shown, and back off the stand-in has every line.
    await shoot(page, 1)
    const shown = await logList(page).locator('li').allInnerTexts()
    expect(shown.length).toBeGreaterThan(heard.length)
    await settings.click()
    await logSwitch(page).click()
    await expect(announcer(page).locator('p')).toHaveText([...shown].reverse())
  })
}

test('a press outside the in-game settings panel closes it', async ({ page }) => {
  await page.goto('./')
  await startBattle(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(logSwitch(page)).toBeVisible()
  // Pressing inside the panel keeps it open.
  await logSwitch(page).click()
  await expect(logSwitch(page)).toHaveAttribute('aria-checked', 'true')
  await page.locator('.game__turn').click()
  await expect(logSwitch(page)).toHaveCount(0)
  await expect(page.locator(LOG)).toBeVisible()
})

test('weapon keys typed in the settings panel do not pick a weapon', async ({ page }) => {
  await page.goto('./')
  await startBattle(page)
  const tip = page.getByTestId('weapon-tooltip')
  await page.getByRole('button', { name: 'Settings' }).click()
  await logSwitch(page).focus()
  await page.keyboard.press('2')
  await expect(tip).not.toHaveClass(/weapon__tip--shown/)
  await expect(logSwitch(page)).toBeFocused()
  // Outside the panel the same key still asks for the locked special.
  await page.keyboard.press('Escape')
  await page.keyboard.press('2')
  await expect(tip).toHaveClass(/weapon__tip--shown/)
})
