import { writeFile } from 'node:fs/promises'
import type { Locator, Page, TestInfo } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { startBattle, waitForBattle } from './helpers.ts'

type Faction = 'Fremen' | 'House Harkonnen'
type Sample = { red: number; minContrast: number }

// Each test plays part of a match until the AI has hit every ship in your fleet.
test.describe.configure({ timeout: 180_000 })

const FLEET = ['sandcrawler', 'carryall', 'harvester-a', 'harvester-b', 'ornithopter']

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

const isYourTurn = (page: Page) =>
  page.evaluate(
    () => document.querySelector('.game__turn')?.textContent?.startsWith('Your turn') ?? false,
  )

/** Fires at the next unknown enemy cell in reading order, so the Hard AI out-shoots you. */
const sweep = (page: Page) =>
  page.evaluate(() => {
    const cells = [
      ...document.querySelectorAll<HTMLButtonElement>('section[aria-label="Enemy dunes"] button'),
    ]
    cells.find((e) => /, unknown(, worm sign)?$/.test(e.getAttribute('aria-label') ?? ''))?.click()
  })

/**
 * Reads a screenshot in the page and measures the hit marker: the share of strong red pixels, and
 * the lowest WCAG contrast between the red X and the four gaps between its arms (the scorch over
 * sand or ship art). Miss cells are measured the same way and must hold no red at all.
 */
async function measure(page: Page, png: Buffer): Promise<Sample> {
  return page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const { data, width, height } = ctx.getImageData(0, 0, img.width, img.height)
    const lin = (v: number) => {
      const s = v / 255
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    const lum = (r: number, g: number, b: number) =>
      0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    let red = 0
    let redLum = 0
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!]
      if (r >= 200 && g <= 80 && b <= 80) {
        red++
        redLum += lum(r, g, b)
      }
    }
    if (red === 0) return { red: 0, minContrast: 0 }
    const fill = redLum / red
    const at = (fx: number, fy: number) => {
      let sum = 0
      let n = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = Math.round(fx * width) + dx
          const y = Math.round(fy * height) + dy
          const i = (y * width + x) * 4
          sum += lum(data[i]!, data[i + 1]!, data[i + 2]!)
          n++
        }
      }
      return sum / n
    }
    const gaps = [at(0.5, 0.24), at(0.24, 0.5), at(0.76, 0.5), at(0.5, 0.76)]
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    return {
      red: red / (width * height),
      minContrast: Math.min(...gaps.map((g) => ratio(fill, g))),
    }
  }, png.toString('base64'))
}

async function expectVisibleHit(page: Page, cell: Locator, what: string) {
  // On phones the weapon bar sticks to the bottom of the screen; keep the cell clear of it.
  await cell.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const sample = await measure(page, await cell.screenshot({ animations: 'disabled' }))
  expect(sample.red, `${what}: share of red pixels`).toBeGreaterThan(0.08)
  expect(sample.minContrast, `${what}: red X against its backdrop`).toBeGreaterThanOrEqual(3)
}

/** Union of the ship's cell rects on your board, padded so the art around the hit shows too. */
async function shipClip(page: Page, id: string) {
  const box = await page
    .locator(`section[aria-label="Your dunes"] .afloat-ship[data-ship-id="${id}"]`)
    .boundingBox()
  if (!box) throw new Error(`no art for ${id}`)
  const pad = 6
  return {
    x: box.x - pad,
    y: box.y - pad,
    width: box.width + 2 * pad,
    height: box.height + 2 * pad,
  }
}

/** Hit cells on your board, grouped by the afloat ship whose art they sit on. */
const ownHitsByShip = (page: Page) =>
  page.evaluate(() => {
    const board = document.querySelector('section[aria-label="Your dunes"]')!
    const ships = [...board.querySelectorAll<HTMLElement>('.afloat-ship')].map((el) => ({
      id: el.dataset.shipId!,
      rect: el.getBoundingClientRect(),
    }))
    const cells = [...board.querySelectorAll<HTMLButtonElement>('button.cell')]
    const out: Record<string, number[]> = {}
    cells.forEach((cell, index) => {
      if (!cell.classList.contains('cell--hit')) return
      const r = cell.getBoundingClientRect()
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
      const ship = ships.find(
        (s) => x > s.rect.left && x < s.rect.right && y > s.rect.top && y < s.rect.bottom,
      )
      if (ship) (out[ship.id] ??= []).push(index)
    })
    return out
  })

/** Saves the screenshot under the test's output folder and attaches it to the report. */
async function attach(testInfo: TestInfo, name: string, body: Buffer) {
  const path = testInfo.outputPath(name)
  await writeFile(path, body)
  await testInfo.attach(name, { path, contentType: 'image/png' })
}

for (const faction of ['Fremen', 'House Harkonnen'] as const satisfies readonly Faction[]) {
  for (const viewport of [
    { name: 'desktop', width: 1280, height: 900 },
    { name: 'mobile', width: 390, height: 844 },
  ]) {
    test(`${faction} on ${viewport.name}: a red hit marker shows clearly on every ship and on the sand`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize(viewport)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await seedRandom(page, 21)
      await page.clock.install()
      await page.goto('./?seed=42')
      await page.getByRole('button', { name: /Difficulty/ }).click()
      await startBattle(page, faction)

      const slug = `${faction === 'Fremen' ? 'fremen' : 'harkonnen'}-${viewport.name}`
      const own = page.locator('section[aria-label="Your dunes"] button.cell')
      const enemy = page.locator('section[aria-label="Enemy dunes"]')
      const captured = new Set<string>()
      let sandChecked = false
      let missChecked = false

      // A sandworm can sink a ship in one strike before a single hit shows on it. If the match
      // ends with a ship never seen hit, play again and keep collecting.
      let matches = 1
      for (let step = 0; step < 1200 && captured.size < FLEET.length; step++) {
        await page.clock.runFor(500)
        if (await page.locator('.endscreen').isVisible()) {
          if (matches++ >= 4) break
          await page.getByRole('button', { name: 'Play again' }).click()
          await page.getByRole('button', { name: 'Shuffle' }).click()
          await page.getByRole('button', { name: 'Start Battle' }).click()
          await waitForBattle(page)
          continue
        }
        if (!(await isYourTurn(page))) continue

        for (const [id, cells] of Object.entries(await ownHitsByShip(page))) {
          if (captured.has(id)) continue
          captured.add(id)
          await expectVisibleHit(page, own.nth(cells[0]!), `${slug} ${id}`)
          await attach(
            testInfo,
            `${slug}-${id}.png`,
            await page.screenshot({ clip: await shipClip(page, id), animations: 'disabled' }),
          )
        }

        const sandHit = enemy.locator('button.cell--hit').first()
        if (!sandChecked && (await sandHit.count()) > 0) {
          sandChecked = true
          await expectVisibleHit(page, sandHit, `${slug} enemy sand`)
          await attach(testInfo, `${slug}-enemy-sand.png`, await sandHit.screenshot())
        }

        const miss = enemy.locator('button.cell--miss:not(.cell--worm):not(.cell--last)').first()
        if (!missChecked && (await miss.count()) > 0) {
          missChecked = true
          const sample = await measure(page, await miss.screenshot({ animations: 'disabled' }))
          expect(sample.red, `${slug}: a miss stays neutral, with no red`).toBeLessThan(0.005)
          await expect(miss.locator('svg.marker--miss circle')).toHaveCount(1)
        }

        await sweep(page)
      }

      expect([...captured].sort()).toEqual([...FLEET].sort())
      expect(sandChecked).toBe(true)
      expect(missChecked).toBe(true)
      await attach(
        testInfo,
        `${slug}-boards.png`,
        await page.locator('.game__boards').screenshot({ animations: 'disabled' }),
      )
    })
  }
}
