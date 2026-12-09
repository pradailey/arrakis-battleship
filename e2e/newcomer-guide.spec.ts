import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { startBattle } from './helpers.ts'

const SECTION_IDS = [
  'overview',
  'fleet',
  'regular',
  'special',
  'sandworms',
  'winning',
  'friend',
] as const

const REQUIRED_GLOSSARY = [
  'Arrakis',
  'Spice',
  'Sandworm',
  'Fremen',
  'House Harkonnen',
  'Ornithopter',
  'Spice Harvester',
  'Carryall',
  'Sandcrawler',
  'Thumper',
  'Lasgun',
] as const

async function openHelp(page: Page) {
  await page.goto('./')
  const opener = page.getByRole('button', { name: 'How to Play' })
  await opener.click()
  const modal = page.getByRole('dialog', { name: 'How to Play' })
  await expect(modal).toBeVisible()
  return { modal, opener }
}

test('tab switching works with the keyboard (ArrowRight, ArrowLeft, Home, End)', async ({
  page,
}) => {
  const { modal } = await openHelp(page)
  const stepsTab = modal.getByRole('tab', { name: 'Step-by-step' })
  const quickTab = modal.getByRole('tab', { name: 'New to Dune? Quick Guide' })
  const stepsPanel = modal.locator('#help-panel-steps')
  const quickPanel = modal.locator('#help-panel-quick')

  await expect(stepsTab).toBeFocused()
  await expect(stepsTab).toHaveAttribute('aria-selected', 'true')
  await expect(quickTab).toHaveAttribute('aria-selected', 'false')
  await expect(stepsPanel).toBeVisible()
  await expect(quickPanel).toBeHidden()

  await page.keyboard.press('ArrowRight')
  await expect(quickTab).toBeFocused()
  await expect(quickTab).toHaveAttribute('aria-selected', 'true')
  await expect(stepsTab).toHaveAttribute('aria-selected', 'false')
  await expect(quickPanel).toBeVisible()
  await expect(stepsPanel).toBeHidden()

  await page.keyboard.press('ArrowLeft')
  await expect(stepsTab).toBeFocused()
  await expect(stepsTab).toHaveAttribute('aria-selected', 'true')
  await expect(stepsPanel).toBeVisible()

  await page.keyboard.press('End')
  await expect(quickTab).toBeFocused()
  await expect(quickPanel).toBeVisible()

  await page.keyboard.press('Home')
  await expect(stepsTab).toBeFocused()
  await expect(stepsPanel).toBeVisible()
})

test('New to Dune? Quick Guide shows quick facts, all 7 sections with alt text, and the glossary', async ({
  page,
}) => {
  const { modal } = await openHelp(page)
  await modal.getByRole('tab', { name: 'New to Dune? Quick Guide' }).click()
  const guide = modal.getByTestId('newcomer-guide')
  await expect(guide).toBeVisible()

  const facts = guide.locator('.newcomer-facts')
  await expect(facts).toContainText('10x10 grid')
  await expect(facts).toContainText('5 ships per side')
  await expect(facts).toContainText('Every 5 moves')
  await expect(facts).toContainText('Every 7 moves')
  await expect(facts).toContainText('Up to 2 charges')
  await expect(facts).toContainText(/play the same/i)

  for (const id of SECTION_IDS) {
    const section = guide.locator(`[data-section="${id}"]`)
    await expect(section).toBeVisible()
    const imgs = section.locator('[role="img"]')
    expect(await imgs.count()).toBeGreaterThan(0)
    for (const label of await imgs.evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label')),
    )) {
      expect(label?.trim().length).toBeGreaterThan(5)
    }
  }

  for (const term of REQUIRED_GLOSSARY) {
    await expect(guide.locator(`[data-term="${term}"]`)).toBeVisible()
  }

  // Static demo boards are inert and never enter the tab order.
  const demoButtons = await guide.evaluate((root) => {
    const focused: string[] = []
    root.querySelectorAll<HTMLElement>('button').forEach((b) => {
      b.focus()
      if (document.activeElement === b) focused.push(b.outerHTML.slice(0, 60))
    })
    return focused
  })
  expect(demoButtons).toEqual([])
})

test('Quick Guide is reachable from start screen, faction select, and in-game help button', async ({
  page,
}) => {
  // 1. Start screen
  await page.goto('./')
  await page.getByRole('button', { name: 'How to Play' }).click()
  let modal = page.getByRole('dialog', { name: 'How to Play' })
  await modal.getByRole('tab', { name: 'New to Dune? Quick Guide' }).click()
  await expect(modal.getByTestId('newcomer-guide')).toBeVisible()
  await modal.getByRole('button', { name: 'Close' }).click()
  await expect(modal).toHaveCount(0)

  // 2. Faction select screen
  await page.getByRole('button', { name: 'Start Match' }).click()
  await expect(page.getByRole('heading', { name: 'Choose your faction' })).toBeVisible()
  const factionHelp = page.getByRole('button', { name: 'How to Play' })
  await expect(factionHelp).toBeVisible()
  await factionHelp.click()
  modal = page.getByRole('dialog', { name: 'How to Play' })
  await modal.getByRole('tab', { name: 'New to Dune? Quick Guide' }).click()
  await expect(modal.getByTestId('newcomer-guide')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(factionHelp).toBeFocused()

  // 3. In-game help button
  await page.goto('./')
  await startBattle(page)
  const gameHelp = page.getByRole('button', { name: 'How to Play' })
  await gameHelp.click()
  modal = page.getByRole('dialog', { name: 'How to Play' })
  await modal.getByRole('tab', { name: 'New to Dune? Quick Guide' }).click()
  await expect(modal.getByTestId('newcomer-guide')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(gameHelp).toBeFocused()
})

test('390px mobile: Quick Guide fits with zero horizontal overflow and scrolls to glossary', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  const { modal } = await openHelp(page)
  await modal.getByRole('tab', { name: 'New to Dune? Quick Guide' }).click()
  await expect(modal.getByTestId('newcomer-guide')).toBeVisible()

  const box = (await modal.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(844)

  await expect(modal.getByRole('button', { name: 'Close', exact: true })).toBeInViewport()

  const overflow = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    panel: (() => {
      const p = document.querySelector('#help-panel-quick')!
      return p.scrollWidth - p.clientWidth
    })(),
  }))
  expect(overflow).toEqual({ page: 0, panel: 0 })

  const glossary = modal.locator('.newcomer-glossary')
  await glossary.scrollIntoViewIfNeeded()
  await expect(glossary).toBeInViewport()
  await context.close()
})

test('reduced motion disables worm sign animation inside the Quick Guide', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { modal } = await openHelp(page)
  await modal.getByRole('tab', { name: 'New to Dune? Quick Guide' }).click()
  const worm = modal.locator('#help-panel-quick .cell--worm').first()
  await expect(worm).toBeVisible()
  expect(await worm.evaluate((e) => getComputedStyle(e, '::after').animationName)).toBe('none')
})
