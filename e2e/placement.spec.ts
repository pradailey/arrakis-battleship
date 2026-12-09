import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { audioCounters, instrumentAudio } from './helpers.ts'

async function gotoPlacement(page: Page, faction?: 'Fremen' | 'House Harkonnen', url = './') {
  await page.goto(url)
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  if (faction) {
    await page.getByRole('radio', { name: new RegExp(`^${faction}\\.`) }).click()
  }
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()
}

const grid = (page: Page) => page.getByRole('grid', { name: /Place your ships/ })
const cellAt = (page: Page, r: number, c: number) =>
  grid(page).locator('.grid__row').nth(r).locator('button.cell').nth(c)

async function findClearRow(page: Page, length: number, startCol = 0): Promise<number> {
  for (let r = 0; r < 10; r++) {
    let clear = true
    for (let c = startCol; c < startCol + length; c++) {
      const label = await cellAt(page, r, c).getAttribute('aria-label')
      if (!label || !label.includes('empty sand')) {
        clear = false
        break
      }
    }
    if (clear) return r
  }
  throw new Error(`No clear row found for length ${length} starting at col ${startCol}`)
}

async function findClearCol(page: Page, length: number, col: number): Promise<number> {
  for (let r = 0; r <= 10 - length; r++) {
    let clear = true
    for (let k = 0; k < length; k++) {
      const label = await cellAt(page, r + k, col).getAttribute('aria-label')
      if (!label || !label.includes('empty sand')) {
        clear = false
        break
      }
    }
    if (clear) return r
  }
  throw new Error(`No clear vertical span found on col ${col}`)
}

async function dragBetween(page: Page, from: Locator, to: Locator) {
  const fromBox = await from.boundingBox()
  const toBox = await to.boundingBox()
  if (!fromBox || !toBox) throw new Error('Missing bounding box for drag')
  await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 10 })
  await page.mouse.up()
}

test.beforeEach(async ({ page }) => {
  await instrumentAudio(page)
})

test('no orientation toggle exists; guide dismisses and reopens via ?', async ({ page }) => {
  await gotoPlacement(page)

  // No leftover orientation toggle or Horizontal/Vertical label
  await expect(page.getByRole('button', { name: /Turn:|Horizontal|Vertical/i })).toHaveCount(0)
  await expect(page.locator('.placement')).not.toContainText(/Turn:/i)

  // Guide is visible with all 4 steps, dismissible, and reopenable via ?
  const guide = page.locator('.placement-guide')
  await expect(guide).toBeVisible()
  await expect(guide.locator('li')).toHaveCount(4)
  await expect(guide).toContainText('Select a ship.')
  await expect(guide).toContainText('Drag it onto the grid.')
  await expect(guide).toContainText('to rotate.')
  await expect(guide).toContainText('Press Start Battle when all ships are placed.')

  await page.getByRole('button', { name: 'Dismiss guide' }).click()
  await expect(guide).toHaveCount(0)

  await page.getByRole('button', { name: 'Placement guide' }).click()
  await expect(guide).toBeVisible()
  await expect(guide.locator('kbd.keycap', { hasText: /^R$/ })).toBeVisible()

  // Bottom-right controls box is removed; only the top guide remains
  await expect(page.locator('.controls-hint')).toHaveCount(0)
  await expect(page.locator('[aria-label="Placement controls"]')).toHaveCount(0)
})

test('ship tray shows faction ShipArt, selection state, drag to place, and moving a placed ship', async ({
  page,
}) => {
  await gotoPlacement(page, 'House Harkonnen')

  // All 5 ships listed in tray with Harkonnen ShipArt
  const trayShips = page.locator('.dock__ship')
  await expect(trayShips).toHaveCount(5)
  await expect(page.locator('.dock__icon svg.ship-art[data-faction="harkonnen"]')).toHaveCount(5)

  // First ship (Sandcrawler) is selected by default
  const sandcrawlerBtn = page.locator('.dock__ship[data-ship-id="sandcrawler"]')
  await expect(sandcrawlerBtn).toHaveAttribute('aria-pressed', 'true')

  // Select Ornithopter (size 2) and drag it onto a clear cell
  const orniBtn = page.locator('.dock__ship[data-ship-id="ornithopter"]')
  await orniBtn.click()
  await expect(orniBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(sandcrawlerBtn).toHaveAttribute('aria-pressed', 'false')

  const row1 = await findClearRow(page, 2, 0)
  await dragBetween(page, orniBtn, cellAt(page, row1, 0))

  // Placed checkmark appears and ShipArt renders on the grid with matching faction/type
  await expect(orniBtn.locator('.dock__check')).toBeVisible()
  const gridOrni = page.locator('.placement__ship[data-ship-id="ornithopter"] svg.ship-art')
  await expect(gridOrni).toBeVisible()
  await expect(gridOrni).toHaveAttribute('data-ship', 'ornithopter')
  await expect(gridOrni).toHaveAttribute('data-faction', 'harkonnen')

  // Drag the placed ship to another clear row to move it
  const row2 =
    (await findClearRow(page, 2, 5)) === row1
      ? await findClearRow(page, 2, 6)
      : await findClearRow(page, 2, 5)
  const targetCol = row2 === row1 ? 6 : 5
  await dragBetween(page, cellAt(page, row1, 0), cellAt(page, row2, targetCol))

  await expect(cellAt(page, row1, 0)).toHaveAttribute('aria-label', /empty sand/)
  await expect(cellAt(page, row2, targetCol)).toHaveAttribute('aria-label', /Ornithopter/)
})

async function expectEdgeRulesHold(page: Page, url: string) {
  await gotoPlacement(page, undefined, url)

  // Hovering near right edge with 5-cell Sandcrawler shows invalid preview. Boulders are checked
  // before the edge, so use a row whose last two cells are open sand.
  const edgeRow = await findClearRow(page, 2, 8)
  await cellAt(page, edgeRow, 8).hover()
  await expect(grid(page).locator('.cell--preview-bad').first()).toBeVisible()

  const beforeStarts = (await audioCounters(page)).starts
  await cellAt(page, edgeRow, 8).click()
  await expect(page.locator('.dock__message')).toContainText('edge of the dunes')
  expect((await audioCounters(page)).starts).toBeGreaterThan(beforeStarts)
  await expect(page.locator('.dock__check')).toHaveCount(0)

  // Press R to orient vertically, then place Ornithopter vertically on the right edge (col 9)
  await page.locator('.dock__ship[data-ship-id="ornithopter"]').click()
  await page.keyboard.press('r')
  const colRow = await findClearCol(page, 2, 9)
  await cellAt(page, colRow, 9).hover()
  await expect(grid(page).locator('.cell--preview')).toHaveCount(2)
  await cellAt(page, colRow, 9).click()
  await expect(page.locator('.dock__ship[data-ship-id="ornithopter"] .dock__check')).toBeVisible()

  // Check if col 8 on colRow is clear so clamping rotation near right edge succeeds
  const leftLabel = await cellAt(page, colRow, 8).getAttribute('aria-label')
  if (leftLabel?.includes('empty sand')) {
    await cellAt(page, colRow, 9).click()
    await expect(cellAt(page, colRow, 8)).toHaveAttribute('aria-label', /Ornithopter/)
    await expect(cellAt(page, colRow, 9)).toHaveAttribute('aria-label', /Ornithopter/)
  }
}

test('live preview, invalid placement rejected with error sound, and rotation near edges', async ({
  page,
}) => {
  await expectEdgeRulesHold(page, './')
})

// Seed 10 puts a boulder on J1, inside the Sandcrawler's spot at I1.
test('the edge check still runs off the edge when a boulder sits in the top-right corner', async ({
  page,
}) => {
  await expectEdgeRulesHold(page, './?seed=10')
})

test('keyboard arrows move selected ship preview and Enter places it', async ({ page }) => {
  await gotoPlacement(page)
  const orniBtn = page.locator('.dock__ship[data-ship-id="ornithopter"]')
  await orniBtn.click()

  const clearRow = await findClearRow(page, 2, 1)
  await cellAt(page, clearRow, 0).focus()
  await page.keyboard.press('ArrowRight')
  await expect(grid(page).locator('.cell--preview')).toHaveCount(2)
  await page.keyboard.press('Enter')

  await expect(orniBtn.locator('.dock__check')).toBeVisible()
  await expect(cellAt(page, clearRow, 1)).toHaveAttribute('aria-label', /Ornithopter/)
})

test('placement screen fits a 375px mobile viewport with no horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await gotoPlacement(page)

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  for (const selector of ['.placement-guide', '.grid-wrap', '.dock']) {
    const box = await page.locator(selector).boundingBox()
    expect(box, selector).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(375)
  }
  await expect(page.locator('.controls-hint')).toHaveCount(0)
})

test('touch devices show the touch guide and support tap-to-select then tap-to-rotate', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
  })
  const page = await context.newPage()
  await gotoPlacement(page)

  const guide = page.locator('.placement-guide')
  await expect(guide).toHaveAttribute('data-input-mode', 'touch')
  await expect(guide).toContainText('Tap it again to rotate.')
  await expect(guide.locator('kbd.keycap')).toHaveCount(0)
  await expect(page.locator('.controls-hint')).toHaveCount(0)

  await page.getByRole('button', { name: 'Shuffle' }).tap()
  const shipCell = page.locator('.placement__grid button.cell--ship').first()
  await shipCell.tap()
  await expect(page.locator('.dock__message')).toContainText('selected')
  await shipCell.tap()
  await expect(page.locator('.dock__message')).toHaveText(/rotated|Can't rotate/)
  await context.close()
})

test('after Shuffle, pressing R with no ship selected says to select one first', async ({
  page,
}) => {
  await gotoPlacement(page)
  await page.getByRole('button', { name: 'Shuffle' }).click()
  const before = await grid(page)
    .locator('button.cell--ship')
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  await page.keyboard.press('r')
  await expect(page.locator('.dock__message')).toHaveText(/Select a ship first/)
  const after = await grid(page)
    .locator('button.cell--ship')
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  expect(after).toEqual(before)
})

test('dock messages use tap wording on a touch screen', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
  })
  const page = await context.newPage()
  await gotoPlacement(page)
  await page.getByRole('button', { name: 'Shuffle' }).tap()
  const message = page.locator('.dock__message')

  await page.locator('.dock__ship[data-ship-id="carryall"]').tap()
  await expect(message).toContainText('Carryall selected')
  await expect(message).not.toHaveText(/click|press R/i)

  await page.locator('.dock__ship[data-ship-id="carryall"]').tap()
  await grid(page).locator('button.cell:not(.cell--ship)').first().tap()
  await expect(message).not.toHaveText(/click|press R/i)
  await context.close()
})
