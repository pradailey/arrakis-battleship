import { readFileSync } from 'node:fs'
import type { Page, TestInfo } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { showBattleLog, startBattle } from './helpers.ts'

const DESKTOP = { width: 1280, height: 800 }
const MOBILE = { width: 390, height: 844 }
const VIEWPORTS = [
  ['desktop', DESKTOP],
  ['mobile', MOBILE],
] as const

/** Same list the scene uses to keep the distant figures clear of the UI. */
const CONTROLS =
  'button, input, select, summary, a[href], label, h1, h2, h3, p, li, nav, section, [role="dialog"], [role="toolbar"], .panel, .grid-wrap, .game__turn'

type TextSample = {
  text: string
  ratio: number
  plainRatio: number
  needed: number
  overScene: boolean
}

/**
 * Measures every visible piece of UI text against the pixels actually behind it: the text is
 * made transparent, the viewport is captured, and each glyph box is compared with its own colour
 * (including any element opacity). The 5th-percentile pixel is used so a single stray sand grain
 * does not decide the result. A second capture with the scene hidden tells which text the scene
 * actually shows through; text on an opaque panel or button is not the background's concern.
 */
async function textContrast(page: Page): Promise<TextSample[]> {
  const items = await page.evaluate(() => {
    const parse = (c: string) => {
      const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]
      return { r: m[0]!, g: m[1]!, b: m[2]!, a: m[3] ?? 1 }
    }
    const out: {
      text: string
      rects: { x: number; y: number; w: number; h: number }[]
      color: { r: number; g: number; b: number; a: number }
      large: boolean
    }[] = []
    const walker = document.createTreeWalker(document.querySelector('.app')!, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement
      const text = node.textContent?.trim() ?? ''
      if (!el || !text || el.closest('.desert, .sr-only, [aria-disabled="true"], :disabled'))
        continue
      const style = getComputedStyle(el)
      if (style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)') continue
      const color = parse(style.webkitTextFillColor || style.color)
      if (color.a === 0) continue // gradient-filled carved lettering has its own outline and glow
      let opacity = 1
      for (let e: Element | null = el; e; e = e.parentElement) {
        opacity *= Number(getComputedStyle(e).opacity)
      }
      if (opacity < 0.05) continue
      color.a *= opacity
      const range = document.createRange()
      range.selectNodeContents(node)
      const rects = [...range.getClientRects()]
        .filter((r) => r.width >= 3 && r.height >= 6)
        .filter((r) => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)
        .filter((r) => {
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          return !!top && (top === el || el.contains(top) || top.contains(el))
        })
        .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }))
      if (!rects.length) continue
      const size = parseFloat(style.fontSize)
      const large = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700)
      out.push({ text, rects, color, large })
    }
    return out
  })
  const style = await page.addStyleTag({
    content: `.app *, .app *::before, .app *::after { color: transparent !important;
      -webkit-text-fill-color: transparent !important; text-shadow: none !important;
      caret-color: transparent !important; }`,
  })
  const shot = (await page.screenshot({ animations: 'disabled' })).toString('base64')
  const noScene = await page.addStyleTag({ content: '.desert { visibility: hidden !important; }' })
  const plain = (await page.screenshot({ animations: 'disabled' })).toString('base64')
  await noScene.evaluate((el) => (el as Element).remove())
  await style.evaluate((el) => (el as Element).remove())
  return page.evaluate(
    async ({ items, shot, plain }) => {
      const load = async (png: string) => {
        const img = new Image()
        img.src = `data:image/png;base64,${png}`
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(img, 0, 0)
        return { img, ctx }
      }
      const { img, ctx } = await load(shot)
      const { ctx: plainCtx } = await load(plain)
      const scale = img.width / innerWidth
      const lum = (r: number, g: number, b: number) => {
        const f = (v: number) => {
          const s = v / 255
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
      }
      return items.map(({ text, rects, color, large }) => {
        const contrast = (br: number, bg: number, bb: number) => {
          const fg = lum(
            color.r * color.a + br * (1 - color.a),
            color.g * color.a + bg * (1 - color.a),
            color.b * color.a + bb * (1 - color.a),
          )
          const back = lum(br, bg, bb)
          return (Math.max(fg, back) + 0.05) / (Math.min(fg, back) + 0.05)
        }
        const low = (list: number[]) => {
          list.sort((a, b) => a - b)
          return list[Math.floor(list.length * 0.05)] ?? 21
        }
        const ratios: number[] = []
        const plainRatios: number[] = []
        let diff = 0
        for (const r of rects) {
          const x0 = Math.max(0, Math.floor(r.x * scale))
          const y0 = Math.max(0, Math.floor(r.y * scale))
          const w = Math.min(img.width - x0, Math.ceil(r.w * scale))
          const h = Math.min(img.height - y0, Math.ceil(r.h * scale))
          if (w <= 0 || h <= 0) continue
          const data = ctx.getImageData(x0, y0, w, h).data
          const bare = plainCtx.getImageData(x0, y0, w, h).data
          for (let i = 0; i < data.length; i++) diff += Math.abs(data[i]! - bare[i]!)
          for (let i = 0; i < data.length; i += 4) {
            ratios.push(contrast(data[i]!, data[i + 1]!, data[i + 2]!))
            plainRatios.push(contrast(bare[i]!, bare[i + 1]!, bare[i + 2]!))
          }
        }
        return {
          text: text.slice(0, 40),
          ratio: Math.round(low(ratios) * 100) / 100,
          plainRatio: Math.round(low(plainRatios) * 100) / 100,
          needed: large ? 3 : 4.5,
          // Average change per channel when the scene is hidden; sand grains alone stay below 2.
          overScene: diff / Math.max(1, ratios.length * 4) > 2,
        }
      })
    },
    { items, shot, plain },
  )
}

async function expectReadableText(page: Page, where: string) {
  // Every visible text must pass, whether the scene shows through or it sits on an opaque panel
  // or button (BUG-F20-6, BUG-F20-7: theme colours below AA on their own backing).
  const weak = (await textContrast(page)).filter((s) => s.ratio < s.needed)
  expect(weak, `${where}: text below WCAG AA contrast`).toEqual([])
}

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, 'page scrolls horizontally').toBeLessThanOrEqual(clientWidth)
}

/** Shown figures stay at their own edge and clear of every control; hidden ones are invisible. */
async function expectFiguresClear(page: Page, where: string) {
  await page.waitForTimeout(900) // panels fade in over up to 0.6 s, then the figures fade 0.4 s
  const report = await page.evaluate((selector) => {
    const controls = [...document.querySelectorAll(selector)]
      .filter((el) => !el.closest('.desert'))
      .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((el) => ({ name: el.tagName + '.' + el.className, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width * r.height >= 4)
    return [...document.querySelectorAll<HTMLElement>('.desert__spot')].map((spot) => {
      const r = spot.querySelector('svg')!.getBoundingClientRect()
      const shown = spot.dataset.fit === 'shown'
      const hits = shown
        ? controls
            .filter(
              ({ r: c }) =>
                r.left < c.right && c.left < r.right && r.top < c.bottom && c.top < r.bottom,
            )
            .map(({ name }) => name)
        : []
      return {
        figure: spot.querySelector('svg')!.dataset.figure,
        shown,
        opacity: Number(getComputedStyle(spot).opacity),
        left: r.left,
        right: r.right,
        width: innerWidth,
        hits,
      }
    })
  }, CONTROLS)
  expect(report).toHaveLength(2)
  for (const f of report) {
    if (!f.shown) {
      expect(f.opacity, `${where}: hidden ${f.figure} must not show`).toBe(0)
      continue
    }
    expect(f.hits, `${where}: ${f.figure} sits behind a control`).toEqual([])
    if (f.figure === 'ornithopter') expect(f.left).toBeLessThan(f.width * 0.1)
    else expect(f.right).toBeGreaterThan(f.width * 0.9)
  }
  return report
}

async function checkScreen(page: Page, info: TestInfo, label: string, name: string) {
  await expect(page.locator('.desert')).toHaveCount(1)
  await expectNoHorizontalScroll(page)
  const figures = await expectFiguresClear(page, `${label} ${name}`)
  await expectReadableText(page, `${label} ${name}`)
  const path = info.outputPath(`${label}-${name}.png`)
  await page.screenshot({ path, animations: 'disabled' })
  await info.attach(`${label}-${name}`, { path, contentType: 'image/png' })
  return figures
}

for (const [label, viewport] of VIEWPORTS) {
  test(`scene sits behind every screen at ${label} size with readable text`, async ({
    page,
  }, info) => {
    test.setTimeout(90_000)
    await page.setViewportSize(viewport)
    await page.goto('./')
    const start = await checkScreen(page, info, label, 'start')
    if (label === 'desktop') expect(start.every((f) => f.shown)).toBe(true)
    const thopter = start.find((f) => f.figure === 'ornithopter')
    expect(thopter?.shown, `${label} start: ornithopter should be visible at left edge`).toBe(true)
    expect(
      await page.locator('[data-figure="ornithopter"] [data-part="wing"]').count(),
    ).toBeGreaterThanOrEqual(4)

    await page.getByRole('button', { name: 'Settings' }).click()
    await checkScreen(page, info, label, 'start-settings')
    await page.getByRole('button', { name: 'Settings' }).click()

    await page.getByRole('button', { name: 'How to Play' }).click()
    await checkScreen(page, info, label, 'how-to-play')
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Start Match' }).click()

    await page.getByRole('button', { name: 'Play vs AI' }).click()
    await checkScreen(page, info, label, 'faction')
    await page.getByRole('radio', { name: /^House Harkonnen\./ }).click()
    await checkScreen(page, info, label, 'faction-harkonnen')

    await page.getByRole('button', { name: 'Continue to Deployment' }).click()
    await checkScreen(page, info, label, 'placement')
    if (label === 'mobile') {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await checkScreen(page, info, label, 'placement-scrolled')
      await page.evaluate(() => window.scrollTo(0, 0))
    }

    await page.getByRole('button', { name: 'Shuffle' }).click()
    await page.getByRole('button', { name: 'Start Battle' }).click()
    await expect(page.locator('.game__status')).toBeVisible()
    await checkScreen(page, info, label, 'battle')
    if (label === 'mobile') {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await checkScreen(page, info, label, 'battle-scrolled')
      await page.evaluate(() => window.scrollTo(0, 0))
    }

    await page.getByRole('button', { name: 'Settings' }).click()
    await checkScreen(page, info, label, 'battle-settings')
    await page.getByRole('switch', { name: 'Battle log' }).click()
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.locator('section[aria-label="Battle log"]')).toBeVisible()
    await checkScreen(page, info, label, 'battle-log')
  })
}

/** Fires at the first unknown enemy cell when it is the player's turn. */
function fireOnce(): 'over' | 'fired' | 'waiting' {
  if (document.querySelector('.endscreen')) return 'over'
  if (!document.querySelector('.game__turn')?.textContent?.startsWith('Your turn')) return 'waiting'
  const cell = [
    ...document.querySelectorAll<HTMLButtonElement>('section[aria-label="Enemy dunes"] button'),
  ].find((b) => /, unknown(, worm sign)?$/.test(b.getAttribute('aria-label') ?? ''))
  cell?.click()
  return 'fired'
}

test('end screen keeps the scene and fits both sizes', async ({ page }, info) => {
  test.setTimeout(180_000)
  await showBattleLog(page)
  await page.clock.install()
  await page.setViewportSize(DESKTOP)
  await page.goto('./')
  await startBattle(page)
  for (let step = 0; step < 800; step++) {
    if ((await page.evaluate(fireOnce)) === 'over') break
    await page.clock.runFor(500)
  }
  await expect(page.locator('.endscreen')).toBeVisible()
  // CSS fades run on real time, while the fake clock also holds back animation frames.
  await page.waitForTimeout(800)
  await page.clock.runFor(2000)
  await page.getByText('Enemy fleet positions').click()
  await expect(page.locator('.endscreen__reveal li').first()).toBeVisible()
  await checkScreen(page, info, 'desktop', 'end')
  await page.setViewportSize(MOBILE)
  await page.clock.runFor(1000)
  await checkScreen(page, info, 'mobile', 'end')
})

test('the scene never draws from Math.random, so seeded matches do not drift with frame rate (BUG-F16-05)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const real = Math.random
    const w = window as unknown as { randomCalls: string[] }
    w.randomCalls = []
    Math.random = () => {
      w.randomCalls.push(new Error('Math.random').stack ?? '')
      return real()
    }
  })
  await page.goto('./')
  await expect(page.locator('.desert')).toHaveCount(1)
  // React DOM draws two random keys once while its module loads; a fixed count shifts nothing.
  await page.evaluate(() => ((window as unknown as { randomCalls: string[] }).randomCalls = []))
  await page.waitForTimeout(1500)
  await page.setViewportSize(MOBILE)
  await page.waitForTimeout(500)
  expect(
    await page.evaluate(() => (window as unknown as { randomCalls: string[] }).randomCalls),
  ).toEqual([])
})

test('reduced motion shows the scene as a still image', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./')
  const still = () =>
    page.evaluate(() => ({
      sand: document.querySelector<HTMLCanvasElement>('.desert__sand')!.toDataURL(),
      running: document
        .getAnimations()
        .filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest('.desert')).length,
    }))
  const first = await still()
  await page.waitForTimeout(1200)
  const second = await still()
  expect(first.running).toBe(0)
  expect(second.running).toBe(0)
  expect(second.sand).toBe(first.sand)
  const a = await page.locator('.desert').screenshot()
  await expect(page.locator('.desert__spot--left')).toHaveAttribute('data-fit', 'shown')
  await page.waitForTimeout(800)
  expect((await page.locator('.desert').screenshot()).equals(a)).toBe(true)
})

test('with motion allowed, sand drifts and the shimmer, dust and grain animate', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('./')
  const sand = () =>
    page.evaluate(() => document.querySelector<HTMLCanvasElement>('.desert__sand')!.toDataURL())
  const before = await sand()
  await page.waitForTimeout(500)
  expect(await sand()).not.toBe(before)
  const names = await page.evaluate(() =>
    document
      .getAnimations()
      .map((a) => (a as CSSAnimation).animationName)
      .filter((n) => n?.startsWith('desert-'))
      .sort(),
  )
  expect(names).toEqual(['desert-dust', 'desert-grain', 'desert-shimmer'])
})

test('background assets stay within the size budget and load nothing over the network', async ({
  page,
}) => {
  const files = [
    'src/components/SandBackground.tsx',
    'src/components/DesertArt.tsx',
    'src/components/DesertScene.css',
    'src/components/sceneFit.ts',
  ]
  const bytes = files.reduce((sum, f) => sum + readFileSync(f).byteLength, 0)
  expect(bytes, 'background source bytes').toBeLessThan(300 * 1024)

  const media: string[] = []
  page.on('request', (r) => {
    if (['image', 'media', 'font'].includes(r.resourceType())) media.push(r.url())
  })
  await page.goto('./')
  await expect(page.locator('.desert__land')).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(media.filter((u) => !u.startsWith('data:'))).toEqual([])
})
