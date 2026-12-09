import { expect, test } from '@playwright/test'
import {
  audioCounters,
  ENEMY_SHOT,
  instrumentAudio,
  MY_SHOT,
  myShotAt,
  showBattleLog,
  startBattle,
} from './helpers.ts'

const KEY = 'arrakis-battleship:settings'

test.beforeEach(async ({ page }) => {
  await instrumentAudio(page)
})

test('no audio before the first interaction; ambient starts once and survives screen changes', async ({
  page,
}) => {
  await page.goto('./')
  await page.waitForTimeout(800)
  expect(await audioCounters(page)).toEqual({ contexts: 0, starts: 0, loops: 0 })
  await page.getByRole('button', { name: 'How to Play' }).click()
  await page.keyboard.press('Escape')
  expect((await audioCounters(page)).contexts).toBe(1)
  expect((await audioCounters(page)).loops).toBe(1)
  await startBattle(page)
  await page.getByRole('button', { name: 'Main menu' }).click()
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  expect((await audioCounters(page)).loops).toBe(1)
})

test('clicks during the AI turn and repeat clicks are ignored', async ({ page }) => {
  await showBattleLog(page)
  await page.goto('./')
  await startBattle(page)
  const enemy = page.locator('section[aria-label="Enemy dunes"] button')
  for (let i = 0; i < 5; i++) await enemy.nth(i).click({ force: true })
  await expect(page.locator('.game__turn')).toContainText('Your turn')
  await enemy.nth(0).click({ force: true })
  await expect(page.locator('.game__turn')).toContainText('Your turn')
  const logs = await page.locator('.log__list li').allInnerTexts()
  expect(logs.filter((l) => MY_SHOT.test(l))).toHaveLength(1)
  expect(logs.filter((l) => ENEMY_SHOT.test(l))).toHaveLength(1)
})

test('keyboard only: arrows move and Enter fires', async ({ page }) => {
  await showBattleLog(page)
  await page.goto('./')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.getByRole('radio', { name: /^Fremen\./ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: /^House Harkonnen\./ })).toBeChecked()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Shuffle' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Start Battle' }).focus()
  await page.keyboard.press('Space')
  // A1 may be a boulder, so match the enemy cell by coordinate only.
  await page
    .locator('section[aria-label="Enemy dunes"]')
    .getByRole('button', { name: /^A1,/ })
    .focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('.log__list li').last()).toContainText(myShotAt('B2'))
})

test('settings survive reload and corrupted storage falls back to defaults', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Settings' }).click()
  const music = page.getByRole('slider', { name: 'Music volume' })
  const sfx = page.getByRole('slider', { name: 'Effects volume' })
  await music.focus()
  await page.keyboard.press('Home')
  await expect(music).toHaveValue('0')
  await sfx.focus()
  await page.keyboard.press('End')
  await expect(sfx).toHaveValue('100')
  await page.getByRole('button', { name: 'Mute sound' }).click()
  await page.getByRole('button', { name: /Difficulty/ }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(music).toHaveValue('0')
  await expect(sfx).toHaveValue('100')
  await expect(page.getByRole('button', { name: 'Unmute sound' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Difficulty/ })).toContainText('Hard')

  await page.getByRole('button', { name: 'Unmute sound' }).click()
  await expect(music).toHaveValue('0')
  await expect(sfx).toHaveValue('100')

  await page.evaluate((k) => localStorage.setItem(k, '{"musicVolume":"loud", nope'), KEY)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Start Match' })).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(music).toHaveValue('60')
  await expect(sfx).toHaveValue('80')
})

test('restarting mid-game starts a clean match', async ({ page }) => {
  await showBattleLog(page)
  await page.goto('./')
  await startBattle(page)
  await page.locator('section[aria-label="Enemy dunes"] button').nth(55).click()
  await page.getByRole('button', { name: 'Main menu' }).click()
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await page.waitForTimeout(1200)
  await expect(page.locator('.log__list li')).toHaveCount(0)
  await expect(page.locator('.game__status')).toContainText('Round 1')
})

test('sliders reach 0 and 100, and mute/unmute keeps the old volume', async ({ page }) => {
  await page.goto('./')
  await page.locator('[aria-controls="volume-panel"]').click()
  const music = page.getByRole('slider', { name: 'Music volume' })
  await music.focus()
  await page.keyboard.press('Home')
  await expect(music).toHaveValue('0')
  await page.keyboard.press('End')
  await expect(music).toHaveValue('100')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
  await expect(music).toHaveValue('97')
  await page.getByRole('button', { name: 'Mute sound' }).click()
  await page.getByRole('button', { name: 'Unmute sound' }).click()
  await expect(music).toHaveValue('97')
  await page.reload()
  await page.locator('[aria-controls="volume-panel"]').click()
  await expect(page.getByRole('slider', { name: 'Music volume' })).toHaveValue('97')
})

test('rapid slider dragging does not stack wind gusts', async ({ page }) => {
  await page.goto('./')
  await page.locator('[aria-controls="volume-panel"]').click()
  const music = page.getByRole('slider', { name: 'Music volume' })
  await music.focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(400)
  const before = (await audioCounters(page)).starts
  const t0 = Date.now()
  for (let i = 0; i < 60; i++) await page.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight')
  const gustsAllowed = Math.ceil((Date.now() - t0) / 300) + 1
  const started = (await audioCounters(page)).starts - before
  expect(started).toBeLessThanOrEqual(gustsAllowed * 2)
})

test('rapid clicking keeps one audio context and throws no errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('./')
  for (let i = 0; i < 15; i++) {
    await page.getByRole('button', { name: 'How to Play' }).click()
    await page.getByRole('button', { name: 'Close' }).click()
  }
  await startBattle(page)
  const enemy = page.locator('section[aria-label="Enemy dunes"] button')
  for (let i = 0; i < 30; i++) await enemy.nth(i).click({ force: true, delay: 0 })
  expect((await audioCounters(page)).contexts).toBe(1)
  expect(errors).toEqual([])
})

test('your ships afloat show their ShipArt on your battle board, not colour alone', async ({
  page,
}) => {
  await page.goto('./')
  await startBattle(page)
  const art = page.locator('.board--own .afloat-ship svg.ship-art')
  await expect(art).toHaveCount(5)
  const ids = await page
    .locator('.board--own .afloat-ship')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-ship-id')).sort())
  expect(ids).toEqual(['carryall', 'harvester-a', 'harvester-b', 'ornithopter', 'sandcrawler'])
  await expect(page.locator('.board--enemy .afloat-ship')).toHaveCount(0)
})
