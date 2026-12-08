import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { startBattle } from './helpers.ts'

type Start = { t: number; file: boolean }
type Log = { starts: Start[]; reveals: number[]; peaks: number[] }

/**
 * Logs, on the page's clock, when each sound source starts (and whether it plays a decoded file:
 * the launch or the explosion) and when a sunk wreck appears. It also taps the audio
 * output and records the loudest sample of each block that reaches the speakers.
 */
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __sink: Log }
    w.__sink = { starts: [], reveals: [], peaks: [] }
    for (const proto of [AudioBufferSourceNode.prototype, OscillatorNode.prototype]) {
      const start = proto.start
      proto.start = function (this: AudioScheduledSourceNode, ...args: number[]) {
        const buffer = this instanceof AudioBufferSourceNode ? this.buffer : null
        // The synth noise buffer is 4 s long; the explosion files are about 1 s and 2 s.
        const file = buffer !== null && buffer.duration < 3
        w.__sink.starts.push({ t: Date.now(), file })
        return start.apply(this, args as [])
      } as typeof proto.start
    }
    const connect = AudioNode.prototype.connect as (...a: unknown[]) => unknown
    const taps = new WeakSet<BaseAudioContext>()
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      const ctx = this.context
      if (args[0] === ctx.destination && !taps.has(ctx)) {
        taps.add(ctx)
        const tap = ctx.createScriptProcessor(1024, 1, 1)
        tap.onaudioprocess = (e) => {
          const data = e.inputBuffer.getChannelData(0)
          let peak = 0
          for (const v of data) peak = Math.max(peak, Math.abs(v))
          w.__sink.peaks.push(peak)
        }
        connect.call(this, tap)
        connect.call(tap, ctx.destination)
      }
      return connect.apply(this, args)
    } as typeof AudioNode.prototype.connect
    new MutationObserver(() => {
      const n = document.querySelectorAll('.cell--revealed').length
      while (w.__sink.reveals.length < n) w.__sink.reveals.push(Date.now())
    }).observe(document, { subtree: true, childList: true, attributes: true })
  })
}

const readLog = (page: Page) => page.evaluate(() => (window as unknown as { __sink: Log }).__sink)

/** Fires at the enemy, finishing off damaged ships first, while it is the player's turn. */
function takeTurn(): 'fired' | 'waiting' {
  if (!document.querySelector('.game__turn')?.textContent?.startsWith('Your turn')) return 'waiting'
  const cells = [
    ...document.querySelectorAll<HTMLButtonElement>('section[aria-label="Enemy dunes"] button'),
  ]
  const labels = cells.map((e) => e.getAttribute('aria-label') ?? '')
  const unknown = (i: number) => /, unknown(, worm sign)?$/.test(labels[i] ?? '')
  for (let i = 0; i < 100; i++) {
    if (!/, spice spilled/.test(labels[i] ?? '')) continue
    const [r, c] = [Math.floor(i / 10), i % 10]
    for (const [nr, nc] of [
      [r, c + 1],
      [r + 1, c],
      [r, c - 1],
      [r - 1, c],
    ] as const) {
      if (nr >= 0 && nr < 10 && nc >= 0 && nc < 10 && unknown(nr * 10 + nc)) {
        cells[nr * 10 + nc]!.click()
        return 'fired'
      }
    }
  }
  for (let i = 0; i < 100; i++) {
    if ((Math.floor(i / 10) + i) % 2 === 0 && unknown(i)) {
      cells[i]!.click()
      return 'fired'
    }
  }
  const any = labels.findIndex((_, i) => unknown(i))
  cells[any]!.click()
  return 'fired'
}

/** Plays on a fake clock until the first wreck (on either board) is revealed. */
async function playUntilFirstWreck(page: Page) {
  for (let step = 0; step < 400; step++) {
    if ((await readLog(page)).reveals.length > 0) return
    await page.evaluate(takeTurn)
    await page.clock.runFor(100)
  }
  throw new Error('no ship was sunk')
}

async function start(page: Page) {
  await instrument(page)
  await page.clock.install()
  await page.goto('./')
  await startBattle(page)
}

const SINK_DELAY_MS = 900

test('a sinking hit plays the explosion, then the sinking sound as the wreck appears', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await start(page)
  await playUntilFirstWreck(page)
  const { starts, reveals } = await readLog(page)
  const revealAt = reveals[0]!
  const explosion = starts.filter((s) => s.file && s.t <= revealAt).at(-1)!
  // The fake clock keeps running while React commits each step, so allow some lag, never a lead.
  const lag = 150
  expect(revealAt - explosion.t).toBeGreaterThanOrEqual(SINK_DELAY_MS - 20)
  expect(revealAt - explosion.t).toBeLessThanOrEqual(SINK_DELAY_MS + lag)
  // Nothing new starts while the explosion plays out; the sinking sound starts with the wreck.
  const between = starts.filter((s) => s.t > explosion.t + 20 && s.t < revealAt - lag)
  expect(between).toEqual([])
  const sinking = starts.filter((s) => Math.abs(s.t - revealAt) <= lag)
  expect(sinking.length).toBeGreaterThanOrEqual(3)
  expect(sinking.every((s) => !s.file)).toBe(true)
})

test('with sound muted, the explosion and the sinking sound reach the speakers silent', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await start(page)
  await page.getByRole('button', { name: 'Mute sound' }).click()
  await page.clock.runFor(200)
  // The tap starts a few blocks late and first replays the clicks from before the mute.
  await expect
    .poll(async () => (await readLog(page)).peaks.slice(-4), { timeout: 10_000 })
    .toEqual([0, 0, 0, 0])
  await page.evaluate(() => {
    ;(window as unknown as { __sink: Log }).__sink.peaks = []
  })
  await playUntilFirstWreck(page)
  // Let the real audio clock render the sinking sound.
  await page.waitForTimeout(600)
  const { peaks } = await readLog(page)
  expect(peaks.length).toBeGreaterThan(10)
  expect(Math.max(...peaks)).toBe(0)

  // Control: unmuted, the same tap hears the sinking sound and the ambient bed.
  await page.getByRole('button', { name: 'Unmute sound' }).click()
  await page.waitForTimeout(600)
  expect(Math.max(...(await readLog(page)).peaks)).toBeGreaterThan(0.001)
})
