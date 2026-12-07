import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { startBattle } from './helpers.ts'

type Strategy = 'hunt' | 'sweep'

/** Makes Math.random repeatable so each match plays out the same way on every run. */
async function seedRandom(page: Page, seed: number) {
  await page.addInitScript((s) => {
    let a = s >>> 0
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = a
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }, seed)
}

/** Picks the next enemy cell: 'hunt' finishes damaged ships first, 'sweep' goes in reading order. */
function nextTarget(labels: string[], strategy: Strategy): number {
  const unknown = (i: number) => /, unknown(, worm sign)?$/.test(labels[i] ?? '')
  if (strategy === 'hunt') {
    for (let i = 0; i < 100; i++) {
      if (!/, spice spilled/.test(labels[i] ?? '')) continue
      const r = Math.floor(i / 10)
      const c = i % 10
      for (const [dr, dc] of [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ] as const) {
        const nr = r + dr
        const nc = c + dc
        if (nr >= 0 && nr < 10 && nc >= 0 && nc < 10 && unknown(nr * 10 + nc)) return nr * 10 + nc
      }
    }
    for (let i = 0; i < 100; i++) if ((Math.floor(i / 10) + i) % 2 === 0 && unknown(i)) return i
  }
  for (let i = 0; i < 100; i++) if (unknown(i)) return i
  throw new Error('no cell left to fire at')
}

/** Plays the whole match with a fake clock so the AI delay and animations take no real time. */
async function playToEnd(page: Page, strategy: Strategy) {
  const cells = page.locator('section[aria-label="Enemy dunes"] button')
  const snapshot = () =>
    page.evaluate(() => ({
      over: document.querySelector('.endscreen') !== null,
      yourTurn:
        document.querySelector('.game__turn')?.textContent?.startsWith('Your turn') ?? false,
      labels: [...document.querySelectorAll('section[aria-label="Enemy dunes"] button')].map(
        (e) => e.getAttribute('aria-label') ?? '',
      ),
    }))
  for (let shot = 0; shot < 110; shot++) {
    let view = await snapshot()
    for (let wait = 0; !view.over && !view.yourTurn; wait++) {
      if (wait > 40) throw new Error('the player turn never came back')
      await page.clock.runFor(250)
      view = await snapshot()
    }
    if (view.over) break
    await cells.nth(nextTarget(view.labels, strategy)).click()
    await page.clock.runFor(1000)
  }
  await expect(page.locator('.endscreen')).toBeVisible()
}

async function start(page: Page, seed: number, difficulty: 'Easy' | 'Hard' = 'Easy') {
  await seedRandom(page, seed)
  await page.clock.install()
  await page.goto('./')
  if (difficulty === 'Hard') await page.getByRole('button', { name: /Difficulty/ }).click()
  await startBattle(page)
}

test('winning shows the sunrise screen with stats, focus on the headline and an announcement', async ({
  page,
}) => {
  await start(page, 11)
  await playToEnd(page, 'hunt')
  const screen = page.getByRole('dialog')
  await expect(screen).toHaveAttribute('data-result', 'win')
  const headline = page.locator('.endscreen__headline')
  await expect(headline).toBeFocused()
  const text = (await headline.innerText()).trim()
  expect(text).toMatch(/^[A-Z][A-Z ’']{3,}$/)
  await expect(screen).toHaveAccessibleName(text)
  await expect(page.locator('.endscreen [role="status"]')).toContainText(`Victory. ${text}.`)

  await expect(page.locator('.endscene--sunrise .endscene__sun')).toBeVisible()
  await expect(page.locator('.endscene__drift')).toHaveCount(2)
  await expect(page.locator('.endscene__worm')).toHaveCount(0)

  const log = await page.locator('.log__list li').allInnerTexts()
  const mine = log.filter((l) => l.startsWith('You fire at'))
  const hits = mine.filter((l) => l.includes('Spice spilled')).length
  const stat = (name: string) => page.locator('.endscreen__stat', { hasText: name }).locator('dd')
  await expect(stat('Shots')).toHaveText(String(mine.length))
  await expect(stat('Accuracy')).toHaveText(`${Math.floor((hits / mine.length) * 100)}%`)
  await expect(stat('Turns')).toHaveText(
    (await page.locator('.game__status span').first().innerText()).replace('Round ', ''),
  )
  await expect(stat('Ships lost')).toHaveText(/^[0-4] of 5$/)

  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Play again' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(screen.getByRole('button', { name: 'Main menu' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Play again' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('.endscreen summary')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'Play again' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Start Battle' })).toBeVisible()
})

test('losing shows the sandworm over shifting sand, and Main menu works from the keyboard', async ({
  page,
}) => {
  await start(page, 5, 'Hard')
  await playToEnd(page, 'sweep')
  const screen = page.getByRole('dialog')
  await expect(screen).toHaveAttribute('data-result', 'lose')
  const text = (await page.locator('.endscreen__headline').innerText()).trim()
  expect(text).toMatch(/^[A-Z][A-Z ’']{3,}$/)
  await expect(page.locator('.endscreen [role="status"]')).toContainText(`Defeat. ${text}.`)
  await expect(page.locator('.endscene--worm .endscene__worm')).toBeVisible()
  await expect(page.locator('.endscene__sand')).toBeVisible()
  await expect(page.locator('.endscene__sun')).toHaveCount(0)
  await expect(
    page.locator('.endscreen__stat', { hasText: 'Ships lost' }).locator('dd'),
  ).toHaveText('5 of 5')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(screen.getByRole('button', { name: 'Main menu' })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Start Match' })).toBeVisible()
})

test('the headline never repeats in back-to-back matches, even across a reload', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await start(page, 23)
  const seen: string[] = []
  for (let match = 0; match < 3; match++) {
    await playToEnd(page, 'hunt')
    await expect(page.getByRole('dialog')).toHaveAttribute('data-result', 'win')
    seen.push((await page.locator('.endscreen__headline').innerText()).trim())
    expect(seen.at(-1)).toMatch(/^[A-Z][A-Z ’']{3,}$/)
    if (match === 1) {
      await page.reload()
      await startBattle(page)
    } else {
      await page.getByRole('button', { name: 'Play again' }).click()
      await page.getByRole('button', { name: 'Start Battle' }).click()
    }
  }
  expect(seen).toHaveLength(3)
  expect(seen[1]).not.toBe(seen[0])
  expect(seen[2]).not.toBe(seen[1])
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })

  test('the end screen fits a 375px phone and its buttons work by tap', async ({ page }) => {
    await start(page, 11)
    await playToEnd(page, 'hunt')
    await expect(page.getByRole('dialog')).toBeVisible()
    const width = await page.evaluate(() => document.documentElement.clientWidth)
    for (const selector of [
      '.endscreen__panel',
      '.endscreen__headline',
      '.endscreen__stats',
      '.endscreen__actions .btn',
    ]) {
      for (const box of await page
        .locator(selector)
        .evaluateAll((els) =>
          els
            .map((el) => el.getBoundingClientRect())
            .map((r) => ({ left: r.left, right: r.right })),
        )) {
        expect(box.left, `${selector} left edge`).toBeGreaterThanOrEqual(0)
        expect(box.right, `${selector} right edge`).toBeLessThanOrEqual(width)
      }
    }
    const scrolls = await page
      .locator('.endscreen')
      .evaluate((el) => el.scrollWidth > el.clientWidth)
    expect(scrolls).toBe(false)
    const menu = page.getByRole('dialog').getByRole('button', { name: 'Main menu' })
    await menu.scrollIntoViewIfNeeded()
    await expect(menu).toBeInViewport({ ratio: 1 })
    await menu.tap()
    await expect(page.getByRole('button', { name: 'Start Match' })).toBeVisible()
  })
})
