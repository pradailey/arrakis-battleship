import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { ENEMY_SHOT, MY_SHOT, myShotAt, showBattleLog, waitForBattle } from './helpers.ts'

const ROCK = /, boulder, blocked/

const labels = (loc: Locator) =>
  loc.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
const coordsOf = async (loc: Locator) => (await labels(loc)).map((l) => l?.split(',')[0])

const placementGrid = (page: Page) => page.getByRole('grid', { name: /Place your ships/ })
const enemy = (page: Page) => page.locator('section[aria-label="Enemy dunes"]')
const own = (page: Page) => page.locator('section[aria-label="Your dunes"]')

/** Each drawn boulder as its space-separated cells, e.g. "A1 B1 A2". */
const clusterCells = (board: Locator) =>
  board.locator('.rock-cluster').evaluateAll((els) => els.map((e) => e.getAttribute('data-cells')))

// These tests read the battle log, which is off by default.
test.beforeEach(async ({ page }) => {
  await showBattleLog(page)
})

test('placement shows 8 boulder cells that block ships, and Shuffle avoids them', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  const rocks = placementGrid(page).getByRole('button', { name: ROCK })
  await expect(rocks).toHaveCount(8)
  const before = await coordsOf(rocks)

  await rocks.first().click()
  await expect(page.locator('.dock__message')).toHaveText('A boulder blocks that spot.')
  await expect(page.locator('.dock__check')).toHaveCount(0)

  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: 'Shuffle' }).click()
    expect(await coordsOf(rocks)).toEqual(before)
  }
  await expect(page.locator('.dock__check')).toHaveCount(5)
})

test('both boards show the placement boulders; a rock shot is wasted and cannot repeat', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  const placed = await coordsOf(placementGrid(page).getByRole('button', { name: ROCK }))
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)

  expect(await coordsOf(enemy(page).getByRole('button', { name: ROCK }))).toEqual(placed)
  expect(await coordsOf(own(page).getByRole('button', { name: ROCK }))).toEqual(placed)
  expect(await clusterCells(enemy(page))).toEqual(await clusterCells(own(page)))

  const target = enemy(page).getByRole('button', { name: `${placed[0]}, boulder, blocked` })
  await target.click()
  await expect(page.locator('.log__list li').last()).toHaveText(
    new RegExp(`${myShotAt(placed[0]!).source}\\. Shot struck a boulder: shot wasted\\.$`),
  )
  await expect(page.locator('.game__turn')).toContainText('Your turn')
  const wasted = enemy(page).getByRole('button', {
    name: `${placed[0]}, boulder, blocked, shot wasted`,
  })
  await expect(wasted).toHaveAttribute('aria-disabled', 'true')
  await wasted.click({ force: true })
  await page.waitForTimeout(300)
  const logs = await page.locator('.log__list li').allInnerTexts()
  expect(logs.filter((l) => MY_SHOT.test(l))).toHaveLength(1)
})

async function expectAiAvoidsBoulders(page: Page, url: string) {
  await page.goto(url)
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  const rocks = new Set(await coordsOf(placementGrid(page).getByRole('button', { name: ROCK })))
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)
  // Sandworms also strike enemy ships, so pick each target from the live board: a cell fixed in
  // advance may already be swallowed (disabled) by the time the test reaches it.
  const untouched = enemy(page).getByRole('button', { name: /, unknown$/ })
  // Round 5 plays both teams' worm signs and strikes, which take several seconds to animate.
  const yourTurn = () =>
    expect(page.locator('.game__turn')).toContainText('Your turn', { timeout: 15_000 })
  for (let i = 0; i < 12; i++) {
    await yourTurn()
    await untouched.nth((i * 7) % (await untouched.count())).click()
  }
  await yourTurn()
  const log = await page.locator('.log__list li').allInnerTexts()
  const aiShots = log.map((l) => ENEMY_SHOT.exec(l)?.[1]).filter((c) => c !== undefined)
  // From its 8th move the AI may fire its special, which passes over boulders by rule.
  const aiSpecials = log.filter((l) => /^Enemy (thumper|lasgun) /.test(l)).length
  expect(aiShots.length + aiSpecials).toBeGreaterThanOrEqual(12)
  expect(aiShots.filter((c) => rocks.has(c))).toEqual([])
  expect(await labels(own(page).getByRole('button', { name: ROCK }))).not.toContainEqual(
    expect.stringContaining('wasted'),
  )
}

test('the AI never fires at a boulder on your dunes', async ({ page }) => {
  // 12 full rounds include 24 projectile flights + impacts.
  test.setTimeout(60_000)
  await expectAiAvoidsBoulders(page, './')
})

// Seed 42 (boulders: two Ls of 3 and a domino): the worm your 5th move calls swallows the enemy ship cell I5 before round 7 fires there.
test('the boulder check keeps firing when a sandworm has already struck a cell', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await expectAiAvoidsBoulders(page, './?seed=42')
})

test('boulders are visible tiles and tappable on a 375px phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)
  const rock = enemy(page).getByRole('button', { name: ROCK }).first()
  await expect(enemy(page).locator('.rock-cluster__art').first()).toBeVisible()
  const box = await rock.boundingBox()
  expect(box && box.width).toBeGreaterThanOrEqual(24)
  await rock.click()
  await expect(page.locator('.log__list li').last()).toContainText('Shot struck a boulder')
})

test('boulder tiles show the red blocked preview and the aim outline', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await page.locator('.dock__ship[data-ship-id="sandcrawler"]').click()
  const rock = placementGrid(page).getByRole('button', { name: ROCK }).first()
  const plain = await rock.evaluate((el) => getComputedStyle(el).boxShadow)
  await rock.hover()
  await expect(rock).toHaveClass(/cell--preview-bad/)
  const bad = await rock.evaluate((el) => getComputedStyle(el).boxShadow)
  expect(bad).not.toBe(plain)
  expect(bad).toMatch(/0px 0px 0px 3px inset/)

  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)
  const target = enemy(page).getByRole('button', { name: ROCK }).first()
  const idle = await target.evaluate((el) => getComputedStyle(el).boxShadow)
  await target.hover()
  const aimed = await target.evaluate((el) => getComputedStyle(el).boxShadow)
  expect(aimed).not.toBe(idle)
  expect(aimed).toMatch(/0px 0px 0px 2px inset/)
})

/** Cell boxes by coordinate label, read in one pass. */
const cellBoxes = (board: Locator) =>
  board.getByRole('button', { name: ROCK }).evaluateAll((els) =>
    Object.fromEntries(
      els.map((e) => {
        const b = e.getBoundingClientRect()
        return [e.getAttribute('aria-label')!.split(',')[0]!, [b.left, b.top, b.right, b.bottom]]
      }),
    ),
  )

for (const width of [1280, 390]) {
  test(`touching rocks are drawn as one boulder per cluster at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    // Seed 23: a square of 4 at A1, a line of 3 at J2-J4 and a single at H7.
    await page.goto('./?seed=23')
    await page.getByRole('button', { name: 'Start Match' }).click()
    await page.getByRole('button', { name: 'Play vs AI' }).click()
    await page.getByRole('button', { name: 'Continue to Deployment' }).click()
    const board = placementGrid(page)
    await expect(board.getByRole('button', { name: ROCK })).toHaveCount(8)
    expect(await clusterCells(page.locator('.placement__grid'))).toEqual([
      'A1 B1 A2 B2',
      'J2 J3 J4',
      'H7',
    ])
    const shapes = await page
      .locator('.placement__grid .rock-cluster')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-shape')))
    expect(shapes).toEqual(['square', 'line3', 'single'])

    // Labels say which cells belong together, so the merge reads without seeing the art.
    await expect(board.getByRole('button', { name: 'A1, boulder, blocked' })).toHaveAttribute(
      'aria-label',
      'A1, boulder, blocked, joined with B1, A2 and B2',
    )
    await expect(board.getByRole('button', { name: 'H7, boulder, blocked' })).toHaveAttribute(
      'aria-label',
      'H7, boulder, blocked',
    )

    // Each boulder is one image covering all its cells and the gaps between them.
    const boxes = await cellBoxes(board)
    const arts = page.locator('.placement__grid .rock-cluster__art')
    await expect(arts).toHaveCount(3)
    for (const [i, cells] of [
      ['A1', 'B2'],
      ['J2', 'J4'],
      ['H7', 'H7'],
    ].entries()) {
      const art = (await arts.nth(i).boundingBox())!
      const [l, t] = boxes[cells[0]!]!
      const [, , r, b] = boxes[cells[1]!]!
      expect(Math.abs(art.x - l!)).toBeLessThan(1)
      expect(Math.abs(art.y - t!)).toBeLessThan(1)
      expect(Math.abs(art.x + art.width - r!)).toBeLessThan(1)
      expect(Math.abs(art.y + art.height - b!)).toBeLessThan(1)
      expect(
        await arts.nth(i).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
      ).toBe(true)
    }
  })
}

test('a shot on one cell of a boulder bursts, scorches and cracks only that cell', async ({
  page,
}) => {
  await page.goto('./?seed=23')
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)
  const board = enemy(page)
  const artsBefore = await board
    .locator('.rock-cluster__art')
    .evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src))

  await board.getByRole('button', { name: 'J3, boulder, blocked' }).click()
  await expect(board.locator('.rock__burst')).toHaveCount(1)
  await expect(page.locator('.game__turn')).toContainText('Your turn')

  const shot = board.getByRole('button', { name: 'J3, boulder, blocked' })
  await expect(shot).toHaveAttribute(
    'aria-label',
    'J3, boulder, blocked, shot wasted, cracked, joined with J2 and J4',
  )
  await expect(shot).toHaveAttribute('aria-disabled', 'true')
  await expect(shot.locator('.rock__scorch')).toBeVisible()
  await expect(shot.locator('.rock__crack')).toBeVisible()
  for (const name of ['J2', 'J4']) {
    const cell = board.getByRole('button', { name: `${name}, boulder, blocked` })
    await expect(cell).not.toHaveAttribute('aria-disabled', 'true')
    await expect(cell.locator('svg')).toHaveCount(0)
  }
  // The boulder art stays whole: same boulders, same art, nothing removed.
  expect(
    await board
      .locator('.rock-cluster__art')
      .evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src)),
  ).toEqual(artsBefore)
  await expect(board.getByRole('button', { name: ROCK })).toHaveCount(8)
})
