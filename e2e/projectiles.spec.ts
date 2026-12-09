import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import {
  audioCounters,
  ENEMY_SHOT,
  instrumentAudio,
  MY_SHOT,
  showBattleLog,
  startBattle,
} from './helpers.ts'

type ObservedAnim = {
  testId: string
  shooter: string | null
  faction: string | null
  impact: string | null
  result: string | null
  reduced: string | null
  shards: number
  overflow: number
  concurrentProjectiles: number
}

/** Records every projectile/flash/impact element the instant it mounts in the DOM. */
async function observeAnimations(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __anims: ObservedAnim[] }
    w.__anims = []
    const seen = new WeakSet<Element>()
    const record = () => {
      const nodes = document.querySelectorAll(
        '[data-testid="projectile"], [data-testid="projectile-flash"], [data-testid="projectile-impact"]',
      )
      const concurrent = document.querySelectorAll('[data-testid="projectile"]').length
      nodes.forEach((el) => {
        if (seen.has(el)) return
        seen.add(el)
        w.__anims.push({
          testId: el.getAttribute('data-testid') ?? '',
          shooter: el.getAttribute('data-shooter'),
          faction: el.getAttribute('data-faction'),
          impact: el.getAttribute('data-impact'),
          result: el.getAttribute('data-result'),
          reduced: el.getAttribute('data-reduced-motion'),
          shards: el.querySelectorAll('.impact__shard').length,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          concurrentProjectiles: concurrent,
        })
      })
    }
    const obs = new MutationObserver(record)
    obs.observe(document.body, { childList: true, subtree: true })
  })
}

const getAnimations = (page: Page) =>
  page.evaluate(() => (window as unknown as { __anims: ObservedAnim[] }).__anims)

test.beforeEach(async ({ page }) => {
  await instrumentAudio(page)
  await showBattleLog(page)
})

test('player and AI shots animate sequentially, lock input in flight, and trigger audio', async ({
  page,
}) => {
  await page.goto('./')
  await startBattle(page, 'Fremen')
  await observeAnimations(page)

  const enemy = page.locator('section[aria-label="Enemy dunes"] button')
  const enemyGrid = page.locator('section[aria-label="Enemy dunes"] [role="grid"]')
  const beforeAudio = (await audioCounters(page)).starts

  await enemy.nth(0).click()

  // Grid is locked immediately while player's missile is in flight.
  await expect(enemyGrid).toHaveAttribute('aria-disabled', 'true')

  // Rapid clicks while projectile is in flight must not fire a second shot.
  await enemy.nth(1).click({ force: true })
  await enemy.nth(2).click({ force: true })

  // Turn returns cleanly without deadlocking, and exactly 1 player shot + 1 AI shot occurred.
  await expect(page.locator('.game__turn')).toContainText('Your turn')
  await expect(enemyGrid).not.toHaveAttribute('aria-disabled', 'true')

  const anims = await getAnimations(page)
  expect(anims.map((a) => `${a.testId}:${a.shooter}`)).toEqual([
    'projectile:player',
    'projectile-impact:player',
    'projectile:ai',
    'projectile-impact:ai',
  ])
  expect(anims[0]?.faction).toBe('fremen')
  expect(anims[2]?.faction).toBe('harkonnen')
  expect(anims.every((a) => a.concurrentProjectiles <= 1)).toBe(true)

  const logs = await page.locator('.log__list li').allInnerTexts()
  expect(logs.filter((l) => MY_SHOT.test(l))).toHaveLength(1)
  expect(logs.filter((l) => ENEMY_SHOT.test(l))).toHaveLength(1)
  expect((await audioCounters(page)).starts).toBeGreaterThan(beforeAudio)
})

test('firing on a boulder shows rock impact with debris; open cells show ship or sand impact', async ({
  page,
}) => {
  await page.goto('./')
  await startBattle(page)
  await observeAnimations(page)

  const enemy = page.locator('section[aria-label="Enemy dunes"]')
  const rock = enemy.getByRole('button', { name: /, boulder, blocked/ }).first()
  await rock.click()
  await expect(page.locator('.game__turn')).toContainText('Your turn')

  const afterRock = await getAnimations(page)
  const rockImpact = afterRock.find(
    (a) => a.testId === 'projectile-impact' && a.shooter === 'player',
  )
  expect(rockImpact?.impact).toBe('rock')
  expect(rockImpact?.result).toBe('rock')
  expect(rockImpact?.shards).toBe(6)

  // Fire at a non-rock cell and verify impact matches the resolved shot outcome (ship or sand).
  const openCell = enemy.getByRole('button', { name: /, unknown$/ }).first()
  await openCell.click()
  await expect(page.locator('.game__turn')).toContainText('Your turn')

  const allAnims = await getAnimations(page)
  const playerImpacts = allAnims.filter(
    (a) => a.testId === 'projectile-impact' && a.shooter === 'player',
  )
  expect(playerImpacts).toHaveLength(2)
  expect(['ship', 'sand']).toContain(playerImpacts[1]?.impact)
})

test('reduced motion shows a short flash instead of flight and unlocks input', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./')
  await startBattle(page)
  await observeAnimations(page)

  const enemy = page.locator('section[aria-label="Enemy dunes"] button')
  await enemy.nth(12).click()
  await expect(page.locator('.game__turn')).toContainText('Your turn')

  const anims = await getAnimations(page)
  expect(anims.some((a) => a.testId === 'projectile-flash' && a.reduced === 'true')).toBe(true)
  expect(anims.some((a) => a.testId === 'projectile')).toBe(false)
})

test('projectiles and impacts stay within viewport on a 375px phone with no horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('./')
  await startBattle(page)
  await observeAnimations(page)

  const enemy = page.locator('section[aria-label="Enemy dunes"] button')
  await enemy.nth(9).click() // Edge column J1
  await expect(page.locator('.game__turn')).toContainText('Your turn')

  const anims = await getAnimations(page)
  expect(anims.some((a) => a.testId === 'projectile' && a.shooter === 'player')).toBe(true)
  expect(anims.some((a) => a.testId === 'projectile-impact' && a.shooter === 'player')).toBe(true)
  expect(anims.every((a) => a.overflow <= 0)).toBe(true)
})

test('the last-shot outline waits for the impact, the banner tracks the flight, and debris is light', async ({
  page,
}) => {
  await page.goto('./')
  await startBattle(page, 'House Harkonnen')
  await observeAnimations(page)
  const target = page.locator('section[aria-label="Enemy dunes"] button').nth(0)
  await target.click()
  await expect(page.locator('.game__turn')).toContainText('Shot in flight')
  await expect(target).not.toHaveClass(/cell--last/)
  await expect(page.locator('.game__turn')).toContainText('Your turn')
  await expect(target).toHaveClass(/cell--last/)

  const fillPromise = page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const obs = new MutationObserver(() => {
          const shard = document.querySelector('.impact--rock .impact__shard')
          if (!shard) return
          obs.disconnect()
          resolve(getComputedStyle(shard).fill)
        })
        obs.observe(document.body, { childList: true, subtree: true })
      }),
  )
  await page
    .locator('section[aria-label="Enemy dunes"]')
    // The first shot can itself land on a boulder; aim at one nobody has shot yet.
    .getByRole('button', { name: /, boulder, blocked(?!, shot wasted)/ })
    .first()
    .click()
  const fill = await fillPromise
  const [r, g, b] = (fill.match(/\d+/g) ?? []).map(Number)
  const lum = (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255
  expect(lum, `debris fill ${fill} is light enough for dark tiles`).toBeGreaterThan(0.6)
})
