import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { showBattleLog, startBattle } from './helpers.ts'

const ENEMY = 'section[aria-label="Enemy dunes"]'
const OWN = 'section[aria-label="Your dunes"]'
const WRECK_TEXT = 'A sunken wreck blocks the worm'

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Weapons' })
const normal = (page: Page) => bar(page).locator('[data-weapon="maula"], [data-weapon="artillery"]')
const special = (page: Page) => bar(page).locator('[data-weapon="thumper"], [data-weapon="lasgun"]')
const tooltip = (page: Page) => page.getByTestId('weapon-tooltip')
const status = (page: Page) => page.getByTestId('weapon-status-special')
const logItems = (page: Page) => page.locator('.log__list li')
const yourTurn = (page: Page) =>
  expect(page.locator('.game__turn strong')).toHaveText('Your turn.', { timeout: 20_000 })
const unknown = (page: Page) => page.locator(`${ENEMY} button[aria-label$=", unknown"]`)
const enemyCell = (page: Page, r: number, c: number) =>
  page.locator(`${ENEMY} .cell`).nth(r * 10 + c)
const countdown = (n: number) => `Available in ${n} move${n === 1 ? '' : 's'}`

/** Fires one normal shot and waits until it is the player's turn again (worm rounds included). */
async function shoot(page: Page, tap = false, cell = unknown(page).first()) {
  const before = await logItems(page).count()
  if (tap) await cell.tap()
  else await cell.click()
  await expect(logItems(page)).not.toHaveCount(before)
  await yourTurn(page)
}

/** The tooltip is fully on screen and nothing (board, layer or overlay) covers its centre. */
async function expectTooltipOnTop(page: Page, testId: string) {
  const tip = page.getByTestId(testId)
  await expect(tip).toBeVisible()
  const box = await tip.boundingBox()
  const view = page.viewportSize()
  if (!box || !view) throw new Error('no tooltip box')
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(view.width)
  expect(box.y + box.height).toBeLessThanOrEqual(view.height)
  const top = await tip.evaluate((el) => {
    // The tooltip ignores the pointer; let hit-testing see it to read the paint order.
    const html = el as HTMLElement
    html.style.pointerEvents = 'auto'
    const r = el.getBoundingClientRect()
    const hits = [
      [r.left + 4, r.top + 4],
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.right - 4, r.bottom - 4],
    ].map(([x, y]) => el.contains(document.elementFromPoint(x!, y!)))
    html.style.pointerEvents = ''
    return { hits, parent: el.parentElement?.tagName, z: getComputedStyle(el).zIndex }
  })
  // Rendered in a portal on <body>, above every board, layer and overlay.
  expect(top.parent).toBe('BODY')
  expect(top.hits).toEqual([true, true, true])
  expect(Number(top.z)).toBeGreaterThanOrEqual(1000)
}

// These tests read the battle log, which is off by default.
test.beforeEach(async ({ page }) => {
  await showBattleLog(page)
})

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 860 } })

  test('the special earns a charge every 7 moves, stores up to 2 and spends one per strike', async ({
    page,
  }) => {
    test.setTimeout(240_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    // Seed 5 keeps every rock out of the bottom-right corner the Thumper is fired at below.
    await page.goto('./?seed=5')
    await startBattle(page, 'Fremen')
    await expect(normal(page)).toContainText('Maula Pistol')
    await expect(special(page)).toContainText('Thumper Strike')
    await expect(normal(page)).toHaveAttribute('aria-pressed', 'true')

    // No charge: aria-disabled (still focusable, never the disabled attribute), linked tooltip.
    await expect(special(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(special(page)).not.toHaveAttribute('disabled')
    await expect(special(page)).toHaveAttribute('data-charges', '0')
    await expect(special(page)).toContainText('×0')
    const tipId = await special(page).getAttribute('aria-describedby')
    await expect(page.locator(`#${tipId}`)).toContainText(countdown(7))
    await expect(tooltip(page)).toContainText('Thumper Strike')
    await expect(tooltip(page)).toContainText('Area: 3x3')
    await expect(tooltip(page)).toBeHidden()
    await special(page).hover()
    await expect(tooltip(page)).toBeVisible()
    await page.mouse.move(0, 0)
    await expect(tooltip(page)).toBeHidden()
    await special(page).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(special(page)).toBeFocused()
    await expect(tooltip(page)).toBeVisible()

    // A locked click or key 2 only shows the tooltip: no selection, no shot.
    // (Playwright treats aria-disabled as not enabled, so force the real click through.)
    await special(page).click({ force: true })
    await page.keyboard.press('Enter')
    await page.keyboard.press('2')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(logItems(page)).toHaveCount(0)
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(0)

    // Counts 7 down to 1, then the 7th move earns the first charge.
    for (let move = 1; move <= 7; move++) {
      await shoot(page)
      if (move < 7) {
        await expect(status(page)).toHaveText(countdown(7 - move))
        await expect(special(page)).toHaveAttribute('aria-disabled', 'true')
        await expect(special(page)).not.toHaveClass(/weapon--pulse/)
      }
    }
    await expect(special(page)).not.toHaveAttribute('aria-disabled')
    await expect(special(page)).toHaveAttribute('data-state', 'ready')
    await expect(special(page)).toHaveAttribute('data-charges', '1')
    await expect(special(page)).toContainText('×1')
    await expect(status(page)).toHaveText('1 charge ready (max 2)')
    // Available: a soft pulse (static outline under reduced motion), a double border and the count.
    await expect(special(page)).toHaveClass(/weapon--pulse/)
    await expect(special(page)).toHaveCSS('animation-name', 'none')
    await expect(special(page)).toHaveCSS('outline-style', 'solid')
    await expect(special(page)).toHaveCSS('border-top-style', 'double')

    // Switching weapons is free, Escape and the normal weapon both cancel.
    const entries = await logItems(page).count()
    await page.keyboard.press('2')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(special(page)).not.toHaveClass(/weapon--pulse/)
    await page.locator(`${ENEMY} .cell`).nth(44).hover()
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(9)
    // No friendly fire: the Thumper only previews on the enemy board.
    await expect(page.locator(`${OWN} .cell--aim`)).toHaveCount(0)
    // The aim controls fit inside the board column without widening it.
    const own = await page.locator(OWN).boundingBox()
    const slot = await page.locator('[data-slot="weapon-bar"]').boundingBox()
    expect(Math.abs((slot?.width ?? 0) - (own?.width ?? 0))).toBeLessThanOrEqual(1)
    await page.keyboard.press('Escape')
    await expect(normal(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(0)
    await special(page).click()
    await expect(special(page)).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('1')
    await expect(normal(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(logItems(page)).toHaveCount(entries)

    // Fire the Thumper with the mouse at a corner (move 8): the preview clips to 2x2.
    await page.keyboard.press('2')
    const corner = page.locator(`${ENEMY} .cell`).nth(99)
    await corner.hover()
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(4)
    await expect(corner).toHaveAttribute('aria-label', /in the Thumper Strike area/)
    await corner.click()
    // Input is locked until the animation ends.
    await expect(bar(page)).toHaveAttribute('aria-disabled', 'true')
    await expect(logItems(page).filter({ hasText: 'Thumper planted at J10' })).toHaveCount(1)
    await expect(logItems(page).filter({ hasText: /own fleet/ })).toHaveCount(0)
    await yourTurn(page)
    await expect(normal(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(special(page)).toHaveAttribute('data-charges', '0')
    await expect(special(page)).toHaveAttribute('aria-disabled', 'true')
    // Move 8 spent the charge and earned none: the next one comes on move 14.
    await expect(status(page)).toHaveText(countdown(6))
    await expect(special(page)).not.toContainText('Spent')
    await special(page).click({ force: true })
    await page.keyboard.press('2')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(tooltip(page)).toBeVisible()

    // Moves 9-14 earn the second charge; moves 15-21 earn a third, stored up to the cap of 2.
    for (let move = 9; move <= 21; move++) await shoot(page)
    await expect(special(page)).toHaveAttribute('data-charges', '2')
    await expect(special(page)).toContainText('×2')
    await expect(status(page)).toHaveText('2 charges ready (max 2)')
  })

  test('keyboard: arrows aim the lasgun, R turns it and Enter fires', async ({ page }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./')
    await startBattle(page, 'House Harkonnen')
    await expect(normal(page)).toContainText('Harkonnen Artillery')
    await expect(special(page)).toContainText('Lasgun Strike')
    await expect(normal(page)).toHaveAttribute('aria-keyshortcuts', '1')
    await expect(special(page)).toHaveAttribute('aria-keyshortcuts', '2')
    for (let move = 1; move <= 7; move++) await shoot(page)

    await page.keyboard.press('2')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'true')
    await page.locator(`${ENEMY} .cell`).first().focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowRight')
    await expect(page.locator(`${ENEMY} .cell`).nth(11)).toBeFocused()
    // Row 2 from B2, shifted to stay on the board: A2 to I2.
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(9)
    await expect(page.locator(`${OWN} .cell--aim`)).toHaveCount(0)
    await page.keyboard.press('r')
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(9)
    await expect(bar(page).getByRole('button', { name: /Column/ })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(logItems(page).filter({ hasText: /^Lasgun beam sweeps column B/ })).toHaveCount(1)
    await yourTurn(page)
    await expect(special(page)).toHaveAttribute('data-charges', '0')
    await expect(status(page)).toHaveText(countdown(6))
  })

  test('a sunken wreck blocks the Thumper area, with the message, until aimed clear', async ({
    page,
  }) => {
    test.setTimeout(150_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    // Seed 4242 puts the enemy Ornithopter on G1-G2 (checked by a unit test in powers.test.ts).
    await page.goto('./?seed=4242')
    await startBattle(page, 'Fremen')
    await shoot(page, false, enemyCell(page, 0, 6))
    await shoot(page, false, enemyCell(page, 1, 6))
    await expect(enemyCell(page, 1, 6)).toHaveAttribute('aria-label', /lost to the desert/)
    for (let move = 3; move <= 7; move++) await shoot(page, false, unknown(page).last())
    await expect(special(page)).toHaveAttribute('data-charges', '1')

    await page.keyboard.press('2')
    // F3's 3x3 (E2-G4) touches the wreck at G2 and no boulder: shown as invalid, with the message.
    // (H3's area would also hold the I3 boulder, which F21 reports first.)
    const blocked = enemyCell(page, 2, 5)
    await blocked.hover()
    await expect(page.locator(`${ENEMY} .cell--aim-blocked`)).toHaveCount(9)
    await expect(page.getByTestId('aim-hint')).toHaveText(WRECK_TEXT)
    await expect(blocked).toHaveAttribute('aria-label', new RegExp(WRECK_TEXT))
    const entries = await logItems(page).count()
    await blocked.click()
    await expect(logItems(page)).toHaveCount(entries)
    await expect(special(page)).toHaveAttribute('data-charges', '1')
    await expect(special(page)).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: test.info().outputPath('wreck-blocked.png') })

    // J10 is clear of every wreck: a valid preview, and the strike fires.
    const clear = enemyCell(page, 9, 9)
    await clear.hover()
    await expect(page.locator(`${ENEMY} .cell--aim-blocked`)).toHaveCount(0)
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(4)
    await expect(page.getByTestId('aim-hint')).toHaveText('Aim on the enemy dunes')
    await clear.click()
    await expect(logItems(page).filter({ hasText: 'Thumper planted at J10' })).toHaveCount(1)
    await yourTurn(page)
    await expect(special(page)).toHaveAttribute('data-charges', '0')
  })

  test('weapon tooltips float in front of the boards (z-order screenshot)', async ({ page }) => {
    await page.goto('./')
    await startBattle(page, 'House Harkonnen')
    await normal(page).hover()
    await expectTooltipOnTop(page, 'weapon-tooltip-normal')
    await expect(page.getByTestId('weapon-tooltip-normal')).toContainText('Area: Single cell')
    await special(page).hover()
    await expect(page.getByTestId('weapon-tooltip-normal')).toBeHidden()
    await expectTooltipOnTop(page, 'weapon-tooltip')
    await expect(tooltip(page)).toContainText('Area: 9x1')
    await expect(tooltip(page)).toContainText(countdown(7))
    // The tooltip overlaps a board and is drawn over it.
    const tip = await tooltip(page).boundingBox()
    const own = await page.locator(OWN).boundingBox()
    expect(tip && own && tip.y < own.y + own.height && tip.y + tip.height > own.y).toBe(true)
    await page.screenshot({ path: test.info().outputPath('tooltip-desktop.png') })
    await test.info().attach('tooltip-desktop', {
      path: test.info().outputPath('tooltip-desktop.png'),
      contentType: 'image/png',
    })
  })
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('tap shows the locked tooltip; tap to aim, then a double-tapped Confirm fires once', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./')
    await startBattle(page, 'House Harkonnen')
    await special(page).tap({ force: true })
    await expect(tooltip(page)).toBeVisible()
    await expect(status(page)).toHaveText(countdown(7))
    await expect(special(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(logItems(page)).toHaveCount(0)

    for (let move = 1; move <= 7; move++) await shoot(page, true)
    // The charged tooltip is longer than the countdown; it must not push the page sideways.
    await expect(status(page)).toHaveText('1 charge ready (max 2)')
    const sideways = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
    expect(await sideways(), 'page scrolls sideways').toBeLessThanOrEqual(0)
    await special(page).tap()
    await expect(special(page)).toHaveAttribute('aria-pressed', 'true')
    const target = page.locator(`${ENEMY} .cell`).nth(55)
    await target.tap()
    // A tap only aims: nothing fires until Confirm.
    const confirm = bar(page).getByRole('button', { name: 'Confirm at F6' })
    await expect(confirm).toBeVisible()
    await expect(page.locator(`${ENEMY} .cell--aim`)).toHaveCount(9)
    await bar(page).getByRole('button', { name: /Row/ }).tap()
    await expect(bar(page).getByRole('button', { name: /Column/ })).toBeVisible()
    await confirm.dblclick()
    await yourTurn(page)
    await expect(logItems(page).filter({ hasText: /^Lasgun beam sweeps column F/ })).toHaveCount(1)
    await expect(special(page)).toHaveAttribute('data-charges', '0')
    await expect(special(page)).not.toContainText('Spent')
  })

  test('weapon tooltips stay on screen and in front of the boards (z-order screenshot)', async ({
    page,
  }) => {
    await page.goto('./')
    await startBattle(page, 'Fremen')
    // The special's name and charge count never overlap on a narrow bar (BUG-F16-01).
    const name = await special(page).locator('.weapon__name').boundingBox()
    const count = await special(page).getByTestId('weapon-charges').boundingBox()
    if (!name || !count) throw new Error('no name or count box')
    const apart =
      count.y >= name.y + name.height - 1 ||
      count.x >= name.x + name.width - 1 ||
      name.y >= count.y + count.height - 1
    expect(apart, 'name and charge count overlap').toBe(true)
    const overflow = await special(page)
      .locator('.weapon__name')
      .evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow, 'name runs out of its box').toBeLessThanOrEqual(0)
    // Touch has no hover: a tap on either button shows its tooltip (BUG-F16-02).
    await normal(page).tap()
    await expectTooltipOnTop(page, 'weapon-tooltip-normal')
    await expect(page.getByTestId('weapon-tooltip-normal')).toContainText('Maula Pistol')
    await special(page).tap({ force: true })
    await expectTooltipOnTop(page, 'weapon-tooltip')
    await page.screenshot({ path: test.info().outputPath('tooltip-phone.png') })
    await test.info().attach('tooltip-phone', {
      path: test.info().outputPath('tooltip-phone.png'),
      contentType: 'image/png',
    })
  })
})
