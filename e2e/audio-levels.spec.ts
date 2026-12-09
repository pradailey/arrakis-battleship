import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import type { ViteDevServer } from 'vite'
import { createServer } from 'vite'

/**
 * Renders the game's real sound recipes offline in Chromium and measures the samples. The built
 * site bundles the audio code, so this spec serves the sources with a Vite dev server of its own.
 */
type Levels = { musicVolume: number; sfxVolume: number; muted: boolean }
type Cue = { id: string; at: number }
type Measured = { peakDb: number; rmsDb: number; seconds: number; peakAfter: number }

let server: ViteDevServer
let origin: string

test.beforeAll(async () => {
  server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'silent',
    server: { port: 0, host: '127.0.0.1' },
  })
  await server.listen()
  origin = server.resolvedUrls!.local[0]!
})

test.afterAll(async () => {
  await server?.close()
})

/** Plays `cues` through a fresh AudioManager into an OfflineAudioContext and measures the mix. */
function render(page: Page, cues: Cue[], levels: Levels, splitAt = Infinity): Promise<Measured> {
  return page.evaluate(
    async ({ cues, levels, splitAt }) => {
      const managerUrl = '/src/audio/AudioManager.ts'
      const { AudioManager } = (await import(managerUrl)) as {
        AudioManager: new (opts: object) => {
          setLevels(l: object): void
          unlock(): void
          loading: Promise<void>
          play(id: string): boolean
        }
      }
      const files = ['lowFrequency_explosion_000', 'lowFrequency_explosion_001', 'thrusterFire_000']
      const manifest = Object.fromEntries(files.map((f) => [f, `/src/assets/audio/${f}.mp3`]))
      const rate = 44100
      const seconds = 4
      const ctx = new OfflineAudioContext(1, rate * seconds, rate)
      // The retrigger guard reads the offline clock, which renders faster than real time.
      const manager = new AudioManager({
        manifest,
        createContext: () => ctx,
        now: () => ctx.currentTime * 1000,
        warn: () => {},
      })
      manager.setLevels(levels)
      manager.unlock()
      await manager.loading
      for (const cue of cues) {
        if (cue.at === 0) {
          manager.play(cue.id)
          continue
        }
        // Offline time only moves while rendering; suspend there and fire the cue on time.
        void ctx.suspend(cue.at).then(() => {
          manager.play(cue.id)
          void ctx.resume()
        })
      }
      const data = (await ctx.startRendering()).getChannelData(0)
      let peak = 0
      let peakAfter = 0
      let sum = 0
      let last = 0
      for (let i = 0; i < data.length; i++) {
        const a = Math.abs(data[i]!)
        peak = Math.max(peak, a)
        if (i / rate >= splitAt) peakAfter = Math.max(peakAfter, a)
        sum += a * a
        if (a > 0.003) last = i
      }
      const db = (v: number) => (v > 0 ? 20 * Math.log10(v) : -Infinity)
      return {
        peakDb: db(peak),
        rmsDb: last > 0 ? 10 * Math.log10(sum / last) : -Infinity,
        seconds: last / rate,
        peakAfter,
      }
    },
    { cues, levels, splitAt },
  )
}

const full: Levels = { musicVolume: 0, sfxVolume: 100, muted: false }

test.beforeEach(async ({ page }) => {
  await page.goto(origin)
})

test('a hit is louder and longer than a miss or a rock shot, and stays under full scale', async ({
  page,
}) => {
  const hit = await render(page, [{ id: 'hit', at: 0 }], full)
  const miss = await render(page, [{ id: 'miss', at: 0 }], full)
  const rock = await render(page, [{ id: 'rock', at: 0 }], full)
  expect(hit.peakDb).toBeLessThan(-0.5)
  expect(hit.peakDb).toBeGreaterThan(-4)
  expect(hit.rmsDb).toBeGreaterThan(miss.rmsDb + 10)
  expect(hit.rmsDb).toBeGreaterThan(rock.rmsDb + 10)
  expect(hit.peakDb).toBeGreaterThan(miss.peakDb + 6)
  expect(hit.peakDb).toBeGreaterThan(rock.peakDb + 6)
  expect(hit.seconds).toBeGreaterThan(miss.seconds + 0.3)
  expect(hit.seconds).toBeGreaterThan(rock.seconds + 0.3)
  expect(hit.seconds).toBeLessThan(0.9)
})

test('a sinking hit plays the sink explosion, then the sinking sound, without clipping', async ({
  page,
}) => {
  const sink = await render(page, [{ id: 'sink', at: 0 }], full)
  expect(sink.peakDb).toBeLessThan(-1)
  expect(sink.seconds).toBeGreaterThan(1)
  const blast = await render(page, [{ id: 'sinkExplosion', at: 0 }], full)
  expect(blast.peakDb).toBeLessThan(-1)

  // Sinking sound cued at the end of the sink explosion, as the shot queue does (SINK_DELAY_MS).
  const sequence = await render(
    page,
    [
      { id: 'sinkExplosion', at: 0 },
      { id: 'sink', at: 1.6 },
    ],
    full,
    1.6,
  )
  expect(sequence.peakDb).toBeLessThan(-0.5)
  expect(sequence.seconds).toBeGreaterThan(2.5)
  expect(sequence.peakAfter).toBeGreaterThan(0.1)
})

test('the sink explosion is bigger and longer than a plain hit, with a long debris tail', async ({
  page,
}) => {
  const hit = await render(page, [{ id: 'hit', at: 0 }], full)
  const blast = await render(page, [{ id: 'sinkExplosion', at: 0 }], full, 1)
  expect(blast.seconds).toBeGreaterThan(hit.seconds + 0.5)
  expect(blast.rmsDb).toBeGreaterThan(hit.rmsDb)
  expect(blast.peakDb).toBeGreaterThan(hit.peakDb - 3)
  // Still audible a second in, after the hit's whole explosion would have ended.
  expect(blast.peakAfter).toBeGreaterThan(0.01)
})

test('rapid hits fade out the previous explosion instead of stacking into clipping', async ({
  page,
}) => {
  const single = await render(page, [{ id: 'hit', at: 0 }], full)
  const burst = await render(
    page,
    [0, 0.06, 0.12, 0.18, 0.24, 0.3].map((at) => ({ id: 'hit', at })),
    full,
  )
  expect(burst.peakDb).toBeLessThan(0)
  // Stacked explosions would sum; choked ones stay about as loud as one hit.
  expect(burst.rmsDb).toBeLessThan(single.rmsDb + 2)
  expect(burst.seconds).toBeLessThan(single.seconds + 0.4)
})

test('SFX volume scales the hit and sink, and mute silences every sink sound', async ({ page }) => {
  const hit = await render(page, [{ id: 'hit', at: 0 }], full)
  const half = await render(page, [{ id: 'hit', at: 0 }], { ...full, sfxVolume: 50 })
  // volumeToGain(50) = 0.25, about -12 dB.
  expect(hit.peakDb - half.peakDb).toBeGreaterThan(10)
  expect(hit.peakDb - half.peakDb).toBeLessThan(14)

  const cues = [
    { id: 'hit', at: 0 },
    { id: 'sinkExplosion', at: 0.9 },
    { id: 'sink', at: 2.5 },
  ]
  for (const levels of [
    { ...full, muted: true },
    { ...full, sfxVolume: 0 },
  ]) {
    const silent = await render(page, cues, levels)
    expect(silent.peakDb).toBe(-Infinity)
  }
})
