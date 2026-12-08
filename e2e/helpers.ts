import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

/** Counts Web Audio contexts and started sources so tests can assert on sound without hearing it. */
export async function instrumentAudio(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __audio: { contexts: number; starts: number; loops: number }
      AudioContext: typeof AudioContext
    }
    w.__audio = { contexts: 0, starts: 0, loops: 0 }
    const Original = w.AudioContext
    w.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options)
        w.__audio.contexts++
      }
    }
    for (const proto of [AudioBufferSourceNode.prototype, OscillatorNode.prototype]) {
      const start = proto.start as (this: unknown, ...args: unknown[]) => void
      const patched = function (this: { loop?: boolean }, ...args: unknown[]) {
        w.__audio.starts++
        if (this.loop) w.__audio.loops++
        start.apply(this, args)
      }
      Object.defineProperty(proto, 'start', { value: patched, configurable: true, writable: true })
    }
  })
}

export const audioCounters = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __audio: { contexts: number; starts: number; loops: number } })
        .__audio,
  )

export async function startBattle(page: Page, faction?: 'Fremen' | 'House Harkonnen') {
  await page.getByRole('button', { name: 'Start Match' }).click()
  if (faction) {
    await page.getByRole('radio', { name: new RegExp(`^${faction}\\.`) }).click()
  }
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await page.getByRole('button', { name: 'Randomize' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)
}

/** Start Battle locks placement briefly before the battle screen opens; wait for it. */
export async function waitForBattle(page: Page) {
  await expect(page.locator('.game__status')).toBeVisible()
}
