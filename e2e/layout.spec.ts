import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { showBattleLog, startBattle } from './helpers.ts'

type Box = {
  left: number
  right: number
  top: number
  bottom: number
  width: number
  height: number
}

const box = (page: Page, selector: string): Promise<Box> =>
  page.locator(selector).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return {
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    }
  })

const ENEMY = 'section[aria-label="Enemy dunes"]'
const OWN = 'section[aria-label="Your dunes"]'
const LOG = 'section[aria-label="Battle log"]'
const SLOT = '[data-slot="weapon-bar"]'

/** The weapon bar in its slot; returns its first button (the normal weapon). */
async function weaponBar(page: Page) {
  const bar = page.locator(SLOT).getByRole('toolbar', { name: 'Weapons' })
  await expect(bar).toBeVisible()
  return bar.getByRole('button').first()
}

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, 'page scrolls horizontally').toBeLessThanOrEqual(clientWidth)
}

async function expectSameSizedBoards(page: Page) {
  const enemy = await box(page, `${ENEMY} .grid-wrap`)
  const own = await box(page, `${OWN} .grid-wrap`)
  expect(Math.abs(enemy.width - own.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(enemy.height - own.height)).toBeLessThanOrEqual(1)
}

/** Each board's heading bar spans exactly its grid. */
async function expectHeadingsOverGrids(page: Page) {
  for (const board of [ENEMY, OWN]) {
    const heading = await box(page, `${board} h3`)
    const grid = await box(page, `${board} .grid-wrap`)
    expect(Math.abs(heading.left - grid.left), `${board} heading left edge`).toBeLessThanOrEqual(1)
    expect(Math.abs(heading.right - grid.right), `${board} heading right edge`).toBeLessThanOrEqual(
      1,
    )
  }
}

/** Name of the board, slot or log that holds the focused element. */
const focusedRegion = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    if (!el) return null
    if (el.closest('[data-slot="weapon-bar"]')) return 'weapon bar'
    return el.closest('section[aria-label]')?.getAttribute('aria-label') ?? el.tagName
  })

async function tabThroughBattle(page: Page) {
  await page.locator(ENEMY).getByRole('button').first().focus()
  const order = [await focusedRegion(page)]
  // The weapon bar holds two tab stops: the normal weapon and the special.
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab')
    order.push(await focusedRegion(page))
  }
  return order
}

test.describe('desktop', () => {
  for (const viewport of [
    { width: 1280, height: 860 },
    { width: 1024, height: 768 },
    { width: 960, height: 720 },
  ]) {
    test(`at ${viewport.width}px with the log on: log, your board, then the enemy board, level and the same size`, async ({
      page,
    }) => {
      await showBattleLog(page)
      await page.setViewportSize(viewport)
      await page.goto('./')
      await startBattle(page, 'Fremen')
      const log = await box(page, LOG)
      const own = await box(page, `${OWN} .grid-wrap`)
      const enemy = await box(page, `${ENEMY} .grid-wrap`)
      expect(log.right).toBeLessThanOrEqual(own.left)
      expect(own.right).toBeLessThanOrEqual(enemy.left)
      expect(Math.abs(own.top - enemy.top)).toBeLessThanOrEqual(1)
      await expectSameSizedBoards(page)
      await expect(page.locator(`${OWN} h3`)).toContainText('Your fleet: Fremen')
      await expect(page.locator(`${ENEMY} h3`)).toContainText('Enemy fleet: House Harkonnen')

      // The log spans the boards' height and the HUD lines up with the three columns.
      expect(Math.abs(log.top - (await box(page, OWN)).top)).toBeLessThanOrEqual(1)
      expect(log.bottom).toBeGreaterThanOrEqual(own.bottom - 1)
      for (const hud of ['.game__header', '.game__turn']) {
        const h = await box(page, hud)
        expect(Math.abs(h.left - log.left), `${hud} left edge`).toBeLessThanOrEqual(1)
        expect(Math.abs(h.right - enemy.right), `${hud} right edge`).toBeLessThanOrEqual(1)
        expect(h.bottom).toBeLessThanOrEqual(log.top)
      }
      await expect(page.locator('.log__toggle')).toHaveCount(0)
      await expectNoHorizontalScroll(page)
    })
  }

  for (const viewport of [
    { width: 1280, height: 860 },
    { width: 1024, height: 768 },
    { width: 960, height: 720 },
  ]) {
    test(`at ${viewport.width}px with the log off (the default): your board, then the enemy board, centred with no log column`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await page.goto('./')
      await startBattle(page, 'Fremen')
      await expect(page.locator(LOG)).toHaveCount(0)
      const own = await box(page, OWN)
      const enemy = await box(page, ENEMY)
      expect(own.right).toBeLessThanOrEqual(enemy.left)
      expect(enemy.left - own.right, 'gap between the boards').toBeLessThanOrEqual(20)
      expect(Math.abs(own.top - enemy.top)).toBeLessThanOrEqual(1)
      // Centred: the same space on both sides, so no empty column where the log was.
      const width = await page.evaluate(() => document.documentElement.clientWidth)
      expect(Math.abs(own.left - (width - enemy.right))).toBeLessThanOrEqual(2)
      await expectSameSizedBoards(page)
      await expectHeadingsOverGrids(page)
      for (const hud of ['.game__header', '.game__turn']) {
        const h = await box(page, hud)
        expect(Math.abs(h.left - own.left), `${hud} left edge`).toBeLessThanOrEqual(1)
        expect(Math.abs(h.right - enemy.right), `${hud} right edge`).toBeLessThanOrEqual(1)
      }
      const bar = await box(page, SLOT)
      expect(bar.top).toBeGreaterThanOrEqual(own.bottom)
      expect(Math.abs(bar.left - own.left)).toBeLessThanOrEqual(1)
      await expectNoHorizontalScroll(page)
    })
  }

  test('the weapon bar slot sits directly under your board', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 })
    await page.goto('./')
    await startBattle(page)
    await expect(await weaponBar(page)).toBeVisible()
    const own = await box(page, OWN)
    const bar = await box(page, SLOT)
    expect(bar.top).toBeGreaterThanOrEqual(own.bottom)
    expect(bar.top - own.bottom).toBeLessThanOrEqual(16)
    expect(Math.abs(bar.left - own.left)).toBeLessThanOrEqual(1)
    expect(Math.abs(bar.width - own.width)).toBeLessThanOrEqual(1)
    // Desktop keeps the bar in the flow, not stuck to the screen.
    expect(await page.locator(SLOT).evaluate((el) => getComputedStyle(el).position)).toBe('static')
  })

  test('Tab goes enemy board, weapon bar, your board, then the log', async ({ page }) => {
    await showBattleLog(page)
    await page.setViewportSize({ width: 1280, height: 860 })
    await page.goto('./')
    await startBattle(page)
    await weaponBar(page)
    expect(await tabThroughBattle(page)).toEqual([
      'Enemy dunes',
      'weapon bar',
      'weapon bar',
      'Your dunes',
      'Battle log',
    ])
    await expect(page.getByRole('log', { name: 'Battle log' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    expect(await focusedRegion(page)).toBe('Your dunes')
  })

  test('with the log off, Tab goes enemy board, weapon bar, your board and skips the log', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 860 })
    await page.goto('./')
    await startBattle(page)
    await weaponBar(page)
    const order = await tabThroughBattle(page)
    expect(order.slice(0, 4)).toEqual(['Enemy dunes', 'weapon bar', 'weapon bar', 'Your dunes'])
    expect(order[4]).not.toBe('Battle log')
  })

  test('the log is a live region and scrolls back to the newest entry', async ({ page }) => {
    await showBattleLog(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1280, height: 860 })
    await page.goto('./')
    await startBattle(page)
    const list = page.getByRole('log', { name: 'Battle log' })
    await expect(list).toHaveAttribute('aria-live', 'polite')
    await expect(page.locator(`${LOG} .log__empty`)).toHaveText('No shots fired yet.')

    const unknown = page.locator(`${ENEMY} button[aria-label$=", unknown"]`)
    const overflows = () => list.evaluate((el) => el.scrollHeight > el.clientHeight + 4)
    for (let shot = 0; shot < 40 && !(await overflows()); shot++) {
      await unknown.first().click()
      await expect(page.locator('.game__turn')).toContainText('Your turn')
    }
    expect(await overflows(), 'the log never filled up').toBe(true)

    await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    const count = await list.locator('li').count()
    await unknown.first().click()
    await expect(list.locator('li')).not.toHaveCount(count)
    await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(0)
    await expect(list.locator('li').first()).toBeInViewport()
  })
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('with the log on, stacks the enemy board, your board, then a collapsed log', async ({
    page,
  }) => {
    await showBattleLog(page)
    await page.goto('./')
    await startBattle(page, 'House Harkonnen')
    const enemy = await box(page, ENEMY)
    const own = await box(page, OWN)
    const log = await box(page, LOG)
    expect(enemy.bottom).toBeLessThanOrEqual(own.top)
    expect(own.bottom).toBeLessThanOrEqual(log.top)
    for (const b of [enemy, own, log]) {
      expect(b.left).toBeGreaterThanOrEqual(0)
      expect(b.right).toBeLessThanOrEqual(390)
    }
    await expectSameSizedBoards(page)
    await expect(page.locator(`${OWN} h3`)).toContainText('Your fleet: House Harkonnen')
    await expect(page.locator(`${ENEMY} h3`)).toContainText('Enemy fleet: Fremen')

    const toggle = page.getByRole('button', { name: /^Battle log/ })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const list = page.getByRole('log', { name: 'Battle log' })
    expect((await list.boundingBox())?.height ?? 0).toBeLessThanOrEqual(1)

    await page.locator(`${ENEMY} button[aria-label$=", unknown"]`).first().tap()
    await expect(page.locator('.game__turn')).toContainText('Your turn')
    await expect(toggle).toContainText('2 entries')
    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(list.locator('li').first()).toBeVisible()
    await expect(list.locator('li')).toHaveCount(2)
    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  test('with the log off, stacks the enemy board, your board, then the weapon bar', async ({
    page,
  }) => {
    await page.goto('./')
    await startBattle(page, 'Fremen')
    await expect(page.locator(LOG)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Battle log/ })).toHaveCount(0)
    const enemy = await box(page, ENEMY)
    const own = await box(page, OWN)
    expect(enemy.bottom).toBeLessThanOrEqual(own.top)
    for (const b of [enemy, own]) {
      expect(b.left).toBeGreaterThanOrEqual(0)
      expect(b.right).toBeLessThanOrEqual(390)
    }
    await expectSameSizedBoards(page)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const bar = await box(page, SLOT)
    expect(bar.top).toBeGreaterThanOrEqual(own.bottom - 1)
    await expectNoHorizontalScroll(page)
  })

  test('the weapon bar sticks to the bottom of the screen while aiming', async ({ page }) => {
    await showBattleLog(page)
    await page.goto('./')
    await startBattle(page)
    const placeholder = await weaponBar(page)
    // Aiming at the enemy board, the bar is pinned to the bottom edge of the screen.
    await page.locator(ENEMY).evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await expect(placeholder).toBeInViewport({ ratio: 1 })
    const pinned = await box(page, SLOT)
    expect(Math.abs(pinned.bottom - 844)).toBeLessThanOrEqual(1)
    expect(pinned.left).toBeGreaterThanOrEqual(0)
    expect(pinned.right).toBeLessThanOrEqual(390)
    expect(await page.locator(SLOT).evaluate((el) => getComputedStyle(el).position)).toBe('sticky')
    // Scrolled down to your board and the log, it stays on screen.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(placeholder).toBeInViewport({ ratio: 1 })
    expect((await box(page, SLOT)).top).toBeGreaterThanOrEqual((await box(page, LOG)).bottom)
    // The bar floats over the boards and still lets the player fire.
    await page.locator(ENEMY).evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await page.locator(`${ENEMY} button[aria-label$=", unknown"]`).first().tap()
    await expect(page.locator('.log__list li')).not.toHaveCount(0)
  })

  test('Tab goes enemy board, weapon bar, your board, then the log toggle', async ({ page }) => {
    await showBattleLog(page)
    await page.goto('./')
    await startBattle(page)
    await weaponBar(page)
    expect(await tabThroughBattle(page)).toEqual([
      'Enemy dunes',
      'weapon bar',
      'weapon bar',
      'Your dunes',
      'Battle log',
    ])
    await expect(page.getByRole('button', { name: /^Battle log/ })).toBeFocused()
    // The collapsed list is not a hidden tab stop.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('log', { name: 'Battle log' })).not.toBeFocused()
  })
})

for (const width of [320, 390, 600, 768, 844, 959, 960, 1280]) {
  for (const logOn of [true, false]) {
    test(`nothing scrolls sideways at ${width}px with the log ${logOn ? 'on and open' : 'off'}, the settings panel and weapon bar open; headings span their boards`, async ({
      page,
    }) => {
      if (logOn) await showBattleLog(page)
      await page.setViewportSize({ width, height: 800 })
      await page.goto('./')
      await startBattle(page, 'House Harkonnen')
      await expectNoHorizontalScroll(page)
      await weaponBar(page)
      const toggle = page.getByRole('button', { name: /^Battle log/ })
      if (await toggle.count()) await toggle.click()
      await page.getByRole('button', { name: 'Settings' }).click()
      await expectNoHorizontalScroll(page)
      await expectSameSizedBoards(page)
      await expectHeadingsOverGrids(page)
    })
  }
}
