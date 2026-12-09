import type { Locator, Page, TestInfo } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

type Faction = 'Fremen' | 'House Harkonnen'

const FLEET_SPECS = [
  { id: 'sandcrawler', name: 'Sandcrawler', size: 5 },
  { id: 'carryall', name: 'Carryall', size: 4 },
  { id: 'harvester-a', name: 'Spice Harvester A', size: 3 },
  { id: 'harvester-b', name: 'Spice Harvester B', size: 3 },
  { id: 'ornithopter', name: 'Ornithopter', size: 2 },
] as const

async function gotoPlacement(page: Page, faction: Faction, url = './?seed=42') {
  await page.goto(url)
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
  await page.getByRole('radio', { name: new RegExp(`^${faction}\\.`) }).click()
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await expect(page.getByRole('heading', { name: 'Deploy your fleet' })).toBeVisible()
  const closeGuide = page.getByRole('button', { name: 'Dismiss guide' })
  if (await closeGuide.isVisible()) await closeGuide.click()
}

const grid = (page: Page) => page.getByRole('grid', { name: /Place your ships/ })
const cellAt = (page: Page, r: number, c: number) =>
  grid(page).locator('.grid__row').nth(r).locator('button.cell').nth(c)

/**
 * Compares the interior pixels (inset by `margin` px from each edge, inside any focus/selection
 * outline) of two PNG screenshots of the same cell. Returns the fraction of interior pixels whose
 * max RGB channel delta exceeds 20. If an opaque box covers the ship art on rotation, this spikes
 * above 0.4; when the focus/selection overlay is outline-only above the ship art, it stays near 0.
 */
async function interiorPixelDiff(
  page: Page,
  pngA: Buffer,
  pngB: Buffer,
  margin = 6,
): Promise<number> {
  return page.evaluate(
    async ({ a, b, pad }) => {
      const load = async (b64: string) => {
        const img = new Image()
        img.src = `data:image/png;base64,${b64}`
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0)
        return ctx.getImageData(0, 0, img.width, img.height)
      }
      const [imgA, imgB] = await Promise.all([load(a), load(b)])
      const w = Math.min(imgA.width, imgB.width)
      const h = Math.min(imgA.height, imgB.height)
      let total = 0
      let changed = 0
      for (let y = pad; y < h - pad; y++) {
        for (let x = pad; x < w - pad; x++) {
          const iA = (y * imgA.width + x) * 4
          const iB = (y * imgB.width + x) * 4
          const dr = Math.abs(imgA.data[iA]! - imgB.data[iB]!)
          const dg = Math.abs(imgA.data[iA + 1]! - imgB.data[iB + 1]!)
          const db = Math.abs(imgA.data[iA + 2]! - imgB.data[iB + 2]!)
          total++
          if (Math.max(dr, dg, db) > 20) changed++
        }
      }
      return total === 0 ? 1 : changed / total
    },
    { a: pngA.toString('base64'), b: pngB.toString('base64'), pad: margin },
  )
}

/** Verifies the selection outline matches the ship's exact box, is outline-only, and no box covers it. */
async function expectCleanSelectionOutline(
  page: Page,
  shipId: string,
  expectedOrientation: 'h' | 'v',
) {
  const ship = page.locator(`.placement__ship[data-ship-id="${shipId}"]`)
  const outline = page.locator(`.placement__selection-outline[data-ship-id="${shipId}"]`)
  await expect(ship).toHaveAttribute('data-orientation', expectedOrientation)
  await expect(outline).toHaveAttribute('data-orientation', expectedOrientation)

  const shipBox = await ship.boundingBox()
  const outlineBox = await outline.boundingBox()
  expect(shipBox, `${shipId} ship box`).not.toBeNull()
  expect(outlineBox, `${shipId} outline box`).not.toBeNull()

  // Outline footprint must match the rotated ship's footprint within 1 px.
  expect(Math.abs(outlineBox!.x - shipBox!.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(outlineBox!.y - shipBox!.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(outlineBox!.width - shipBox!.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(outlineBox!.height - shipBox!.height)).toBeLessThanOrEqual(1)

  if (expectedOrientation === 'h') {
    expect(outlineBox!.width).toBeGreaterThan(outlineBox!.height)
  } else {
    expect(outlineBox!.height).toBeGreaterThan(outlineBox!.width)
  }

  // Outline must have no opaque fill.
  const outlineStyle = await outline.evaluate((el) => {
    const cs = getComputedStyle(el)
    return { bg: cs.backgroundColor, borderWidth: parseFloat(cs.borderTopWidth) }
  })
  expect(outlineStyle.bg).toBe('rgba(0, 0, 0, 0)')
  expect(outlineStyle.borderWidth).toBeGreaterThan(0)

  // No stale preview boxes or duplicate ghost ship should linger over the rotated ship.
  await expect(grid(page).locator('.cell--preview, .cell--preview-bad')).toHaveCount(0)
  await expect(page.locator('.placement__ship--ghost')).toHaveCount(0)
}

/**
 * Captures the ship's origin cell while focused (right after R-key rotation) and compares its
 * interior pixels against the same cell after blurring focus. Fails if an opaque box covers the art.
 */
async function expectNoOpaqueBoxOverCell(
  page: Page,
  cell: Locator,
  label: string,
  testInfo?: TestInfo,
  artifactName?: string,
) {
  const focusedPng = await cell.screenshot({ animations: 'disabled' })
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  const unfocusedPng = await cell.screenshot({ animations: 'disabled' })
  if (testInfo && artifactName) {
    const path = testInfo.outputPath(artifactName)
    await writeFile(path, focusedPng)
    await testInfo.attach(artifactName, { path, contentType: 'image/png' })
  }
  const diff = await interiorPixelDiff(page, focusedPng, unfocusedPng)
  expect(diff, `${label}: interior pixels covered by opaque box`).toBeLessThan(0.05)
}

for (const faction of ['Fremen', 'House Harkonnen'] as const) {
  test(`${faction}: every ship size rotates cleanly in both orientations via click and R without a box covering it`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await gotoPlacement(page, faction)

    // On ?seed=42, origin (0, 3) = D1 has a clear 5x5 region (D1-H1 and D1-D5 are open sand).
    const r0 = 0
    const c0 = 3

    for (const spec of FLEET_SPECS) {
      await page.getByRole('button', { name: 'Clear' }).click()
      await page.locator(`.dock__ship[data-ship-id="${spec.id}"]`).click()

      // Place horizontally at D1.
      await cellAt(page, r0, c0).click()
      await expect(page.locator(`.placement__ship[data-ship-id="${spec.id}"]`)).toHaveAttribute(
        'data-orientation',
        'h',
      )

      // 1) Click rotation: h -> v.
      await cellAt(page, r0, c0).click()
      await expectCleanSelectionOutline(page, spec.id, 'v')

      // 2) R-key rotation (triggers :focus-visible on D1): v -> h.
      await page.keyboard.press('r')
      await expectCleanSelectionOutline(page, spec.id, 'h')
      await expectNoOpaqueBoxOverCell(
        page,
        cellAt(page, r0, c0),
        `${faction} ${spec.id} R-key h`,
        spec.id === 'sandcrawler' ? testInfo : undefined,
        `${faction.toLowerCase().replace(/\s+/g, '-')}-sandcrawler-r-h.png`,
      )

      // 3) Re-focus ship cell and R-key rotate: h -> v.
      await cellAt(page, r0, c0).focus()
      await page.keyboard.press('r')
      await expectCleanSelectionOutline(page, spec.id, 'v')
      await expectNoOpaqueBoxOverCell(page, cellAt(page, r0, c0), `${faction} ${spec.id} R-key v`)

      // 4) Click rotation back: v -> h.
      await cellAt(page, r0, c0).click()
      await expectCleanSelectionOutline(page, spec.id, 'h')
    }
  })
}

test('rotation blocked by a rock or at the edge keeps ship art uncovered and outline accurate', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  // On ?seed=42, B1-C1/B2 is a rock cluster; A1-A2 is open sand, so rotating a vertical
  // Ornithopter at A1-A2 onto row 1 is blocked by the boulder at B1.
  await gotoPlacement(page, 'Fremen')

  await page.locator('.dock__ship[data-ship-id="ornithopter"]').click()
  await page.keyboard.press('r') // orient vertically
  await cellAt(page, 0, 0).click() // place Ornithopter vertically at A1-A2

  // Click rotation blocked by boulder at B1: selects Ornithopter, keeps it vertical, no opaque box.
  await cellAt(page, 0, 0).click()
  await expect(page.locator('.dock__message')).toContainText("Can't rotate the Ornithopter")
  await expect(page.locator('.dock__message')).toContainText('boulder')
  await expectCleanSelectionOutline(page, 'ornithopter', 'v')

  // R-key rotation while focused on A1 is also blocked by the boulder and must not cover A1.
  await page.keyboard.press('r')
  await expect(page.locator('.dock__message')).toContainText('boulder')
  await expectCleanSelectionOutline(page, 'ornithopter', 'v')
  await expectNoOpaqueBoxOverCell(page, cellAt(page, 0, 0), 'rock-blocked Ornithopter R-key')

  // Edge clamping + edge-blocked rotation:
  // Place Sandcrawler vertically on the right edge (J1-J5) and rotate it -> clamps to F1-J1.
  await page.locator('.dock__ship[data-ship-id="sandcrawler"]').click()
  await cellAt(page, 0, 9).click() // places vertically (orientation is still v) at J1-J5
  await cellAt(page, 0, 9).click() // rotates and clamps horizontally to F1-J1
  await expectCleanSelectionOutline(page, 'sandcrawler', 'h')

  // Now place Carryall horizontally right below it at F2-I2, then move Sandcrawler back to
  // vertical at J1-J5? Even simpler: place Harvester A vertically at I2-I4, rotate Sandcrawler
  // back to vertical at F1-F5? No, test a rotation blocked at the right edge by another ship:
  // Put Carryall vertically at I1-I4, and Ornithopter vertically at J1-J2 -> rotating Ornithopter
  // at J1 clamps to I1-J1, which overlaps Carryall at I1!
  await page.getByRole('button', { name: 'Clear' }).click()
  await page.locator('.dock__ship[data-ship-id="carryall"]').click()
  await page.keyboard.press('r') // v
  await cellAt(page, 0, 8).click() // I1-I4
  await page.locator('.dock__ship[data-ship-id="ornithopter"]').click()
  await cellAt(page, 0, 9).click() // J1-J2 (vertical)

  await cellAt(page, 0, 9).click() // click-rotate blocked by Carryall when clamped at right edge
  await expect(page.locator('.dock__message')).toContainText("Can't rotate the Ornithopter")
  await expect(page.locator('.dock__message')).toContainText('overlaps')
  await expectCleanSelectionOutline(page, 'ornithopter', 'v')

  await page.keyboard.press('r')
  await expect(page.locator('.dock__message')).toContainText('overlaps')
  await expectCleanSelectionOutline(page, 'ornithopter', 'v')
  await expectNoOpaqueBoxOverCell(page, cellAt(page, 0, 9), 'edge-blocked Ornithopter R-key')
})

test('rotating while dragging keeps preview outline-only and never covers the ship', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await gotoPlacement(page, 'Fremen')

  // Place Sandcrawler horizontally at D1-H1.
  await cellAt(page, 0, 3).click()
  const fromBox = await cellAt(page, 0, 3).boundingBox()
  const toBox = await cellAt(page, 0, 6).boundingBox()
  expect(fromBox && toBox).toBeTruthy()

  // Drag Sandcrawler from D1 to G1 (over edge horizontally -> invalid), then press R to rotate
  // vertically (G1-G5 -> valid).
  await page.mouse.move(fromBox!.x + fromBox!.width / 2, fromBox!.y + fromBox!.height / 2)
  await page.mouse.down()
  await page.mouse.move(toBox!.x + toBox!.width / 2, toBox!.y + toBox!.height / 2, { steps: 8 })

  await expect(grid(page).locator('.cell--preview-bad')).toHaveCount(4)
  const badFill = await grid(page)
    .locator('.cell--preview-bad')
    .first()
    .evaluate((el) => getComputedStyle(el, '::after').backgroundColor)
  expect(badFill).toBe('rgba(0, 0, 0, 0)')

  await page.keyboard.press('r')
  await expect(grid(page).locator('.cell--preview')).toHaveCount(5)
  const goodFill = await grid(page)
    .locator('.cell--preview')
    .first()
    .evaluate((el) => getComputedStyle(el, '::after').backgroundColor)
  expect(goodFill).toBe('rgba(0, 0, 0, 0)')

  // Confirm D1 (where drag started and :focus-visible is now active) has no opaque box over it.
  await expectNoOpaqueBoxOverCell(page, cellAt(page, 0, 3), 'drag-start cell after R')
  await page.mouse.up()
})

test('mobile 390px viewport: tap-to-select and tap-to-rotate updates outline with no box covering the ship', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  })
  const page = await context.newPage()
  await gotoPlacement(page, 'Fremen')

  // Place Sandcrawler horizontally at D1-H1.
  await cellAt(page, 0, 3).tap()
  // First tap selects it; second tap rotates it to vertical D1-D5.
  await cellAt(page, 0, 3).tap()
  await expectCleanSelectionOutline(page, 'sandcrawler', 'h')

  await cellAt(page, 0, 3).tap()
  await expectCleanSelectionOutline(page, 'sandcrawler', 'v')
  await expectNoOpaqueBoxOverCell(page, cellAt(page, 0, 3), 'mobile 390px tap-rotated ship')

  await context.close()
})
