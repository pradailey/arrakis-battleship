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

/** A normal shot's log line names the shooter's weapon: Maula dart (Fremen) or Artillery shell (Harkonnen). */
export const MY_SHOT = /^Your (?:Maula dart strikes|Artillery shell lands on) /
export const ENEMY_SHOT =
  /^Enemy (?:Maula dart strikes|Artillery shell lands on) ([A-J](?:10|[1-9]))\b/

/** Matches the log line of the player's normal shot at `cell`, e.g. "B2". */
export const myShotAt = (cell: string) =>
  new RegExp(`^Your (?:Maula dart strikes|Artillery shell lands on) ${cell}\\b`)

/** Turns the battle log on (it is off by default) for every page load in this test. */
export async function showBattleLog(page: Page) {
  await page.addInitScript((key) => {
    let saved: unknown
    try {
      saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    } catch {
      saved = null
    }
    const base = typeof saved === 'object' && saved !== null && !Array.isArray(saved) ? saved : {}
    localStorage.setItem(key, JSON.stringify({ ...base, battleLog: true }))
  }, 'arrakis-battleship:settings')
}

export async function openPlayVsAi(page: Page) {
  await page.getByRole('button', { name: 'Start Match' }).click()
  await page.getByRole('button', { name: 'Play vs AI' }).click()
}

export async function startBattle(page: Page, faction?: 'Fremen' | 'House Harkonnen') {
  await openPlayVsAi(page)
  if (faction) {
    await page.getByRole('radio', { name: new RegExp(`^${faction}\\.`) }).click()
  }
  await page.getByRole('button', { name: 'Continue to Deployment' }).click()
  await page.getByRole('button', { name: 'Shuffle' }).click()
  await page.getByRole('button', { name: 'Start Battle' }).click()
  await waitForBattle(page)
}

/** Start Battle locks placement briefly before the battle screen opens; wait for it. */
export async function waitForBattle(page: Page) {
  await expect(page.locator('.game__status')).toBeVisible()
}
