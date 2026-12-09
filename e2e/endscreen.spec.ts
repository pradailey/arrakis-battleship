import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { MY_SHOT, showBattleLog, startBattle } from './helpers.ts'

type Strategy = 'hunt' | 'sweep'

// Every test here plays at least one whole match.
test.describe.configure({ timeout: 90_000 })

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

/**
 * Runs inside the page: if it is the player's turn, fires at the next enemy cell. 'hunt' finishes
 * damaged ships first, 'sweep' goes in reading order. One call per step keeps a whole match fast.
 */
function takeTurn(strategy: Strategy): 'over' | 'fired' | 'waiting' {
  if (document.querySelector('.endscreen')) return 'over'
  if (!document.querySelector('.game__turn')?.textContent?.startsWith('Your turn')) return 'waiting'
  const cells = [
    ...document.querySelectorAll<HTMLButtonElement>('section[aria-label="Enemy dunes"] button'),
  ]
  const labels = cells.map((e) => e.getAttribute('aria-label') ?? '')
  const unknown = (i: number) => /, unknown(, worm sign)?$/.test(labels[i] ?? '')
  const pick = (): number => {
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
  cells[pick()]!.click()
  return 'fired'
}

/** Plays the whole match with a fake clock so the AI delay and animations take no real time. */
async function playToEnd(page: Page, strategy: Strategy) {
  for (let step = 0; step < 600; step++) {
    if ((await page.evaluate(takeTurn, strategy)) === 'over') break
    await page.clock.runFor(500)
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
  await showBattleLog(page)
  // Seed 12: the hunt strategy wins (seed 11 lost once F21 worms began marking empty sand).
  await start(page, 12)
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
  const mine = log.filter((l) => MY_SHOT.test(l))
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
  const sand = await page.locator('.endscene__sand').evaluate((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return { left: r.left, right: r.right, size: cs.backgroundSize, anim: cs.animationName }
  })
  const width = await page.evaluate(() => window.innerWidth)
  expect(sand.left, 'sand ripples overhang the left edge').toBeLessThan(0)
  expect(sand.right, 'sand ripples overhang the right edge').toBeGreaterThan(width)
  expect(sand.size, 'no fixed tile size that would cut the stripes').toMatch(/^auto/)
  expect(sand.anim).toBe('sand-shift')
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

// BUG-F16-05: the background scene draws from its own generator, so this seeded match replays exactly.
test('the headline never repeats in back-to-back matches, even across a reload', async ({
  page,
}) => {
  // Three whole matches, each now with several specials and their animations.
  test.setTimeout(300_000)
  // Seed 34: the hunt strategy wins three Easy matches in a row under the 7-move recharge.
  await start(page, 34)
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

  for (const { result, seed, strategy, difficulty, scene } of [
    { result: 'lose', seed: 5, strategy: 'sweep', difficulty: 'Hard', scene: '.endscene__worm' },
    { result: 'win', seed: 12, strategy: 'hunt', difficulty: 'Easy', scene: '.endscene__sun' },
  ] as const) {
    test(`the ${result} scene stays in view above the panel on a phone`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await start(page, seed, difficulty)
      await playToEnd(page, strategy)
      await expect(page.getByRole('dialog')).toHaveAttribute('data-result', result)
      const panel = await page.locator('.endscreen__panel').boundingBox()
      const art = await page.locator(scene).boundingBox()
      expect(panel).not.toBeNull()
      expect(art).not.toBeNull()
      const shown = panel!.y - Math.max(0, art!.y)
      expect(shown, `${scene} visible above the panel`).toBeGreaterThanOrEqual(60)
    })
  }
})
