import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { startBattle } from './helpers.ts'

const TITLES = [
  'Choose your faction',
  'Place your ships',
  'Press Start Battle',
  'Fire at the enemy board',
  'Sink all enemy ships to win',
  'The sandworm',
  'Your special weapon',
  'Winning and losing',
  'Playing a friend',
]

async function openHelp(page: Page) {
  await page.goto('./')
  const opener = page.getByRole('button', { name: 'How to Play' })
  await opener.click()
  const modal = page.getByRole('dialog', { name: 'How to Play' })
  await expect(modal).toBeVisible()
  return { modal, opener }
}

const visibleStep = (page: Page) =>
  page.locator('.help__step:not([hidden])').getAttribute('data-step')

test('Next, Back, jump buttons and arrow keys move through every step', async ({ page }) => {
  const { modal } = await openHelp(page)
  const count = modal.locator('.help__count')
  for (const [i, title] of TITLES.entries()) {
    await expect(count).toHaveText(`Step ${i + 1} of ${TITLES.length}: ${title}`)
    await expect(modal.getByRole('heading', { name: `${i + 1}. ${title}` })).toBeVisible()
    const pictures = modal.locator('.help__step:not([hidden]) [role="img"]')
    expect(await pictures.count()).toBeGreaterThan(0)
    for (const label of await pictures.evaluateAll((els) =>
      els.map((e) => e.getAttribute('aria-label')),
    ))
      expect(label?.trim().length).toBeGreaterThan(3)
    if (i < TITLES.length - 1) await modal.getByRole('button', { name: 'Next' }).click()
  }
  const next = modal.getByRole('button', { name: 'Next' })
  await expect(next).toHaveAttribute('aria-disabled', 'true')
  await next.focus()
  await page.keyboard.press('Enter')
  await expect(count).toContainText(`Step ${TITLES.length} of ${TITLES.length}`)
  const friendsStep = modal.locator('[data-step="friends"]')
  await expect(friendsStep.locator('.lobby')).toBeVisible()
  await expect(friendsStep.getByTestId('room-code')).toHaveText('K7M9PQ')
  await expect(friendsStep).toContainText('Waiting for opponent.')
  await modal.getByRole('button', { name: 'Back' }).click()
  await expect(count).toContainText(`Step ${TITLES.length - 1} of ${TITLES.length}`)

  await modal.getByRole('button', { name: 'Step 3: Press Start Battle' }).click()
  await expect(count).toContainText(`Step 3 of ${TITLES.length}`)
  await expect(modal.getByRole('button', { name: 'Step 3: Press Start Battle' })).toHaveAttribute(
    'aria-current',
    'step',
  )
  await page.keyboard.press('ArrowRight')
  expect(await visibleStep(page)).toBe('fire')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  expect(await visibleStep(page)).toBe('place')
  await page.keyboard.press('End')
  expect(await visibleStep(page)).toBe('friends')
  await page.keyboard.press('Home')
  expect(await visibleStep(page)).toBe('faction')
  await page.keyboard.press('ArrowLeft')
  expect(await visibleStep(page)).toBe('faction')
})

test('keyboard only: focus stays in the modal, Enter activates, Esc closes and returns focus', async ({
  page,
}) => {
  const { modal, opener } = await openHelp(page)
  await expect(modal.getByRole('tab', { name: 'Step-by-step' })).toBeFocused()
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab')
    expect(await modal.evaluate((m) => m.contains(document.activeElement))).toBe(true)
  }
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Shift+Tab')
    expect(await modal.evaluate((m) => m.contains(document.activeElement))).toBe(true)
  }
  const tabStops = await modal.evaluate((m) => {
    const stops: string[] = []
    m.querySelectorAll<HTMLElement>('.help__step button').forEach((b) => {
      b.focus()
      if (document.activeElement === b) stops.push(b.outerHTML.slice(0, 60))
    })
    return stops
  })
  expect(tabStops).toEqual([])

  await modal.getByRole('button', { name: 'Next' }).focus()
  await page.keyboard.press('Enter')
  await expect(modal.locator('.help__count')).toContainText(`Step 2 of ${TITLES.length}`)
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('reduced motion turns off the step and worm sign animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { modal } = await openHelp(page)
  await modal.getByRole('button', { name: 'Step 6: The sandworm' }).click()
  const step = modal.locator('.help__step:not([hidden])')
  expect(await step.evaluate((e) => getComputedStyle(e).animationName)).toBe('none')
  const worm = modal.locator('.help__step:not([hidden]) .cell--worm').first()
  await expect(worm).toBeVisible()
  expect(await worm.evaluate((e) => getComputedStyle(e, '::after').animationName)).toBe('none')
})

test('390px touch: every step fits the screen, scrolls inside the modal and swipes', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  const { modal } = await openHelp(page)
  for (const [i] of TITLES.entries()) {
    await modal.getByRole('button', { name: new RegExp(`^Step ${i + 1}:`) }).click()
    const box = (await modal.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(844)
    for (const name of ['Back', 'Next', 'Close'])
      await expect(modal.getByRole('button', { name, exact: true })).toBeInViewport()
    const overflow = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      steps: (() => {
        const s = document.querySelector('.help__steps')!
        return s.scrollWidth - s.clientWidth
      })(),
    }))
    expect(overflow).toEqual({ page: 0, steps: 0 })
  }

  await modal.getByRole('button', { name: 'Step 4: Fire at the enemy board' }).click()
  const steps = modal.locator('.help__steps')
  const sb = (await steps.boundingBox())!
  const swipe = async (from: number, to: number) => {
    const y = sb.y + sb.height / 2
    await steps.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: from, clientY: y })
    await steps.dispatchEvent('pointerup', { pointerType: 'touch', clientX: to, clientY: y + 5 })
  }
  await swipe(300, 120)
  expect(await visibleStep(page)).toBe('sink')
  await swipe(120, 300)
  await swipe(120, 300)
  expect(await visibleStep(page)).toBe('start')
  await swipe(200, 230)
  expect(await visibleStep(page)).toBe('start')
  await context.close()
})

test('320px: the step buttons stay on one row', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const { modal } = await openHelp(page)
  const tops = await modal
    .locator('.help__dot')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
  expect(tops).toHaveLength(TITLES.length)
  expect(new Set(tops).size).toBe(1)

  await modal.getByRole('button', { name: 'Step 9: Playing a friend' }).click()
  const copyTops = await modal
    .locator('.help-lobby .lobby__copy-row .btn')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
  expect(copyTops).toHaveLength(2)
  expect(new Set(copyTops).size).toBe(1)
  const headerAlign = await modal.locator('.help-lobby .screen__header').evaluate((h) => {
    const btn = h.querySelector('.btn')!.getBoundingClientRect()
    const title = h.querySelector('h2')!.getBoundingClientRect()
    return Math.abs(btn.top + btn.height / 2 - (title.top + title.height / 2))
  })
  expect(headerAlign).toBeLessThanOrEqual(2)
})

test('How to Play can be opened in-game from the battle header (BUG-B1-12)', async ({ page }) => {
  await page.goto('./')
  await startBattle(page)
  const opener = page.getByRole('button', { name: 'How to Play' })
  await expect(opener).toBeVisible()
  await opener.click()
  const modal = page.getByRole('dialog', { name: 'How to Play' })
  await expect(modal).toBeVisible()
  await expect(modal.locator('.help__count')).toHaveText(
    `Step 1 of ${TITLES.length}: Choose your faction`,
  )
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(opener).toBeFocused()
})
