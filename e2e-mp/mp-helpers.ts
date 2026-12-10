import type { Browser, BrowserContext, Page } from '@playwright/test'
import { expect } from '@playwright/test'

export type PlayerContext = {
  context: BrowserContext
  page: Page
}

/** Creates an isolated browser context with reduced motion for deterministic, fast MP tests. */
export async function createPlayer(
  browser: Browser,
  options?: { viewport?: { width: number; height: number } },
): Promise<PlayerContext> {
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    viewport: options?.viewport ?? { width: 1280, height: 800 },
  })
  const page = await context.newPage()
  // Enable battle log so tests can verify worm strikes, special weapons, etc.
  await page.addInitScript((key) => {
    let saved: unknown
    try {
      saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    } catch {
      saved = null
    }
    const base = typeof saved === 'object' && saved !== null && !Array.isArray(saved) ? saved : {}
    localStorage.setItem(key, JSON.stringify({ ...base, battleLog: true }))
  }, 'arrakis-battleship:settings')
  return { context, page }
}

/** Host creates a room and returns the 6-character room code. */
export async function createRoom(page: Page): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start Match' }).click()
  const friendBtn = page.getByRole('button', { name: 'Play a Friend' })
  await expect(friendBtn).toBeVisible()
  await expect(friendBtn).not.toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 })
  await friendBtn.click()
  await page.getByRole('button', { name: 'Create Match' }).click()

  const codeEl = page.getByTestId('room-code')
  await expect(codeEl).toHaveText(/^[A-Z0-9]{6}$/, { timeout: 15_000 })
  return (await codeEl.textContent())!.trim()
}

/** Guest joins an existing room by entering the code in the lobby. */
export async function joinByCode(page: Page, code: string): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start Match' }).click()
  const friendBtn = page.getByRole('button', { name: 'Play a Friend' })
  await expect(friendBtn).not.toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 })
  await friendBtn.click()
  await page.getByRole('button', { name: 'Join Match' }).click()
  await page.getByLabel('Room code').fill(code)
  await page.getByRole('button', { name: 'Join' }).click()
}

/** Guest joins an existing room by opening the share link (`/?room=CODE`). */
export async function joinByLink(page: Page, code: string): Promise<void> {
  await page.goto(`/?room=${encodeURIComponent(code)}`)
  await expect(page.getByLabel('Room code')).toHaveValue(code)
  await page.getByRole('button', { name: 'Join' }).click()
}

/** Completes faction selection for both host and guest. */
export async function completeFactionSelect(
  hostPage: Page,
  guestPage: Page,
  hostFaction: 'Fremen' | 'House Harkonnen' = 'Fremen',
): Promise<void> {
  await expect(hostPage.getByRole('radio', { name: /^Fremen\./ })).toBeVisible({ timeout: 15_000 })
  await expect(guestPage.getByRole('radio', { name: /^Fremen\./ })).toBeVisible({ timeout: 15_000 })

  await hostPage.getByRole('radio', { name: new RegExp(`^${hostFaction}\\.`) }).click()
  await hostPage.getByRole('button', { name: 'Continue to Deployment' }).click()

  const guestContinue = guestPage.getByRole('button', { name: 'Continue to Deployment' })
  await expect(guestContinue).not.toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 })
  await guestContinue.click()
}

/** Shuffles and locks in both players' fleets, waiting until both enter battle. */
export async function completePlacement(
  hostPage: Page,
  guestPage: Page,
  options?: { doubleClickStart?: boolean },
): Promise<void> {
  await expect(hostPage.getByRole('button', { name: 'Shuffle' })).toBeVisible({ timeout: 15_000 })
  await expect(guestPage.getByRole('button', { name: 'Shuffle' })).toBeVisible({ timeout: 15_000 })

  await hostPage.getByRole('button', { name: 'Shuffle' }).click()
  await guestPage.getByRole('button', { name: 'Shuffle' }).click()

  const hostStart = hostPage.getByRole('button', { name: 'Start Battle' })
  if (options?.doubleClickStart) {
    await hostStart.dblclick()
  } else {
    await hostStart.click()
  }
  await guestPage.getByRole('button', { name: 'Start Battle' }).click()

  await expect(hostPage.locator('.game__status')).toBeVisible({ timeout: 15_000 })
  await expect(guestPage.locator('.game__status')).toBeVisible({ timeout: 15_000 })
}

/** Returns whichever page currently can fire on the enemy grid (or null if match ended). */
export async function activeTurnPage(
  hostPage: Page,
  guestPage: Page,
): Promise<{ active: Page; waiting: Page; who: 'host' | 'guest' } | null> {
  const canFireSelector = '.board--enemy .grid:not(.grid--disabled)'
  for (let i = 0; i < 80; i++) {
    if (
      (await hostPage.locator('.endscreen').isVisible()) ||
      (await guestPage.locator('.endscreen').isVisible())
    ) {
      return null
    }
    if ((await hostPage.locator(canFireSelector).count()) > 0) {
      return { active: hostPage, waiting: guestPage, who: 'host' }
    }
    if ((await guestPage.locator(canFireSelector).count()) > 0) {
      return { active: guestPage, waiting: hostPage, who: 'guest' }
    }
    await hostPage.waitForTimeout(100)
  }
  return null
}

/** Clicks the first enabled, un-struck, non-rock cell on the player's enemy grid. */
export async function fireNextAvailableCell(page: Page): Promise<boolean> {
  const enemyGrid = page.locator(
    '.board--enemy .grid:not(.grid--disabled) .cell:not([aria-disabled="true"]):not(.cell--rock)',
  )
  const count = await enemyGrid.count()
  if (count === 0) return false
  await enemyGrid.first().click()
  return true
}
