import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { showBattleLog, startBattle } from './helpers.ts'

const ENEMY = 'section[aria-label="Enemy dunes"]'
const logItems = (page: Page) => page.locator('.log__list li')
const unknown = (page: Page) => page.locator(`${ENEMY} button[aria-label$=", unknown"]`)
const yourTurn = (page: Page) =>
  expect(page.locator('.game__turn strong')).toHaveText('Your turn.', { timeout: 20_000 })

type BannerEvent =
  | { kind: 'worm-sign'; overlap: boolean }
  | {
      kind: 'special-ready'
      variant: string | null
      title: string
      detail: string
      liveText: string
      pointerEvents: string
      animName: string
      overlap: boolean
      rect: { left: number; right: number; top: number; bottom: number; width: number }
      boardsRect: { left: number; right: number; top: number; bottom: number; width: number }
      viewportWidth: number
    }

type RecorderWindow = Window & { __bannerEvents?: BannerEvent[] }

async function installBannerRecorder(page: Page) {
  await page.addInitScript(() => {
    const win = window as RecorderWindow
    win.__bannerEvents = []
    const seen = new WeakSet<Element>()

    const record = () => {
      const worm = document.querySelector('[data-testid="worm-sign"]')
      const banner = document.querySelector('[data-testid="special-ready-banner"]')
      if (worm && !seen.has(worm)) {
        seen.add(worm)
        win.__bannerEvents!.push({ kind: 'worm-sign', overlap: Boolean(banner) })
      }
      if (banner && !seen.has(banner)) {
        seen.add(banner)
        const live = document.querySelector('[data-testid="special-ready-live"]')
        const boards = document.querySelector('.game__boards')
        const r = banner.getBoundingClientRect()
        const br = boards?.getBoundingClientRect() ?? r
        const style = getComputedStyle(banner)
        win.__bannerEvents!.push({
          kind: 'special-ready',
          variant: banner.getAttribute('data-variant'),
          title: banner.querySelector('.special-ready-banner__title')?.textContent?.trim() ?? '',
          detail: banner.querySelector('.special-ready-banner__detail')?.textContent?.trim() ?? '',
          liveText: live?.textContent?.trim() ?? '',
          pointerEvents: style.pointerEvents,
          animName: style.animationName,
          overlap: Boolean(worm),
          rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width },
          boardsRect: {
            left: br.left,
            right: br.right,
            top: br.top,
            bottom: br.bottom,
            width: br.width,
          },
          viewportWidth: window.innerWidth,
        })
      }
    }

    const observer = new MutationObserver(record)
    const start = () => {
      if (!document.body) return
      observer.observe(document.body, { childList: true, subtree: true })
      record()
    }
    if (document.body) start()
    else window.addEventListener('DOMContentLoaded', start, { once: true })
  })
}

async function clearRecorder(page: Page) {
  await page.evaluate(() => {
    ;(window as RecorderWindow).__bannerEvents = []
  })
}

async function readRecorder(page: Page): Promise<BannerEvent[]> {
  return page.evaluate(() => (window as RecorderWindow).__bannerEvents ?? [])
}

async function shoot(page: Page, tap = false) {
  const before = await logItems(page).count()
  const cell = unknown(page).first()
  if (tap) await cell.tap()
  else await cell.click()
  await expect(logItems(page)).not.toHaveCount(before)
  await yourTurn(page)
}

test.beforeEach(async ({ page }) => {
  await showBattleLog(page)
})

test.describe('special-ready notice (desktop)', () => {
  test.use({ viewport: { width: 1280, height: 860 } })

  test('shows on moves 7, 14 (behind worm banner) and 21 (full), never on other moves', async ({
    page,
  }) => {
    test.setTimeout(240_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await installBannerRecorder(page)
    await page.goto('./?seed=5')
    await startBattle(page, 'Fremen')

    for (let move = 1; move <= 21; move++) {
      await clearRecorder(page)
      await shoot(page)
      const events = await readRecorder(page)
      const specials = events.filter((e) => e.kind === 'special-ready')

      if (move === 7) {
        expect(specials).toHaveLength(1)
        const b = specials[0]!
        expect(b.variant).toBe('ready')
        expect(b.title).toBe('SPECIAL WEAPON READY')
        expect(b.detail).toBe('Thumper Strike · 1/2 charges')
        expect(b.liveText).toBe('Special weapon ready: Thumper Strike (1/2 charges).')
        expect(b.pointerEvents).toBe('none')
        expect(b.animName).toBe('special-ready-fade')
        expect(b.overlap).toBe(false)
        // Centered near the top of the board area.
        const bannerCenter = (b.rect.left + b.rect.right) / 2
        const boardsCenter = (b.boardsRect.left + b.boardsRect.right) / 2
        expect(Math.abs(bannerCenter - boardsCenter)).toBeLessThanOrEqual(4)
        expect(b.rect.top - b.boardsRect.top).toBeLessThanOrEqual(40)
      } else if (move === 14) {
        // Move 14 triggers both the worm-warning banner and the 2nd charge: worm banner goes first.
        const kinds = events.map((e) => e.kind)
        expect(kinds).toContain('worm-sign')
        expect(kinds).toContain('special-ready')
        expect(kinds.indexOf('worm-sign')).toBeLessThan(kinds.indexOf('special-ready'))
        expect(events.every((e) => !e.overlap)).toBe(true)

        expect(specials).toHaveLength(1)
        const b = specials[0]!
        expect(b.variant).toBe('ready')
        expect(b.title).toBe('SPECIAL WEAPON READY')
        expect(b.detail).toBe('Thumper Strike · 2/2 charges')
        expect(b.liveText).toBe('Special weapon ready: Thumper Strike (2/2 charges).')
      } else if (move === 21) {
        expect(specials).toHaveLength(1)
        const b = specials[0]!
        expect(b.variant).toBe('full')
        expect(b.title).toBe('CHARGES FULL')
        expect(b.detail).toBe('Thumper Strike · 2/2 charges')
        expect(b.liveText).toBe('Thumper Strike charges full (2/2 charges).')
        expect(b.overlap).toBe(false)
      } else {
        expect(specials, `move ${move} should not show special-ready banner`).toHaveLength(0)
      }
    }
  })
})

test.describe('special-ready notice (mobile 390px)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('shows Lasgun Strike banner cleanly inside the 390px viewport with no overflow', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await installBannerRecorder(page)
    await page.goto('./?seed=5')
    await startBattle(page, 'House Harkonnen')

    for (let move = 1; move <= 7; move++) {
      await clearRecorder(page)
      await shoot(page, true)
      const events = await readRecorder(page)
      const specials = events.filter((e) => e.kind === 'special-ready')
      if (move < 7) {
        expect(specials).toHaveLength(0)
      } else {
        expect(specials).toHaveLength(1)
        const b = specials[0]!
        expect(b.variant).toBe('ready')
        expect(b.title).toBe('SPECIAL WEAPON READY')
        expect(b.detail).toBe('Lasgun Strike · 1/2 charges')
        expect(b.pointerEvents).toBe('none')
        expect(b.rect.left).toBeGreaterThanOrEqual(0)
        expect(b.rect.right).toBeLessThanOrEqual(b.viewportWidth)
      }
    }
  })
})
