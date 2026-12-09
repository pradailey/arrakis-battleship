import { describe, expect, it, vi } from 'vitest'
import { SINK_DELAY_MS } from '../game/shotQueue'
import type { SoundId } from './AudioManager'
import {
  AudioManager,
  CHOKE_SECONDS,
  DECODED_FILE_PEAK,
  RECIPES,
  RETRIGGER_MS,
  volumeToGain,
  WIND_THROTTLE_MS,
} from './AudioManager'
import type { StartedSource } from './fakeAudioContext'
import { asContext, FakeAudioContext, peakBound, spanOf, trace } from './fakeAudioContext'
import { HEAVY_EXPLOSION_SECONDS, SAND_SINK_SECONDS, SINK_EXPLOSION_SECONDS } from './synth'

const allFiles = Object.fromEntries(
  Object.values(RECIPES).flatMap((r) =>
    (r.files ?? []).map(({ file }) => [file, `/audio/${file}.mp3`]),
  ),
)

function setup(opts: { manifest?: Record<string, string>; fail?: boolean } = {}) {
  const ctx = new FakeAudioContext()
  const createContext = vi.fn(() => asContext(ctx))
  const warn = vi.fn()
  let clock = 0
  const manager = new AudioManager({
    manifest: opts.manifest ?? allFiles,
    createContext,
    warn,
    now: () => clock,
    fetchArrayBuffer: (url) =>
      opts.fail ? Promise.reject(new Error(`404 ${url}`)) : Promise.resolve(new ArrayBuffer(8)),
  })
  return { ctx, manager, createContext, warn, tick: (ms: number) => (clock += ms) }
}

describe('AudioManager', () => {
  it('does not create a context or play anything before unlock', () => {
    const { manager, createContext } = setup()
    expect(manager.play('click')).toBe(false)
    expect(manager.play('miss')).toBe(false)
    expect(manager.windPreview('music')).toBe(false)
    manager.startAmbient()
    manager.setLevels({ musicVolume: 10, sfxVolume: 10, muted: false })
    expect(createContext).not.toHaveBeenCalled()
    expect(manager.unlocked).toBe(false)
    expect(manager.ambientPlaying).toBe(false)
  })

  it('unlocks once, resumes the context and starts the ambient bed', async () => {
    const { ctx, manager, createContext } = setup()
    manager.unlock()
    manager.unlock()
    await manager.loading
    expect(createContext).toHaveBeenCalledTimes(1)
    expect(ctx.resumed).toBeGreaterThan(0)
    expect(manager.ambientPlaying).toBe(true)
    expect(manager.play('click')).toBe(true)
  })

  it('never restarts the ambient bed', () => {
    const { ctx, manager } = setup()
    manager.unlock()
    const before = ctx.started.length
    manager.startAmbient()
    manager.startAmbient()
    expect(ctx.started.length).toBe(before)
  })

  it('mute silences both channels and unmute restores the previous volumes', () => {
    const { manager } = setup()
    manager.unlock()
    manager.setLevels({ musicVolume: 40, sfxVolume: 90, muted: false })
    expect(manager.gainOf('master')).toBe(1)
    manager.setLevels({ musicVolume: 40, sfxVolume: 90, muted: true })
    expect(manager.gainOf('master')).toBe(0)
    manager.setLevels({ musicVolume: 40, sfxVolume: 90, muted: false })
    expect(manager.gainOf('master')).toBe(1)
    expect(manager.gainOf('music')).toBeCloseTo(volumeToGain(40))
    expect(manager.gainOf('sfx')).toBeCloseTo(volumeToGain(90))
  })

  it('ramps volume changes instead of jumping (no zipper noise while dragging)', () => {
    const { ctx, manager } = setup()
    manager.unlock()
    const [master, music, sfx] = ctx.gains
    for (const g of [master, music, sfx]) g!.gain.events = []
    manager.setLevels({ musicVolume: 20, sfxVolume: 50, muted: true })
    for (const [g, target] of [
      [master, 0],
      [music, volumeToGain(20)],
      [sfx, volumeToGain(50)],
    ] as const) {
      const events = g!.gain.events
      expect(events.some((e) => e.type === 'value')).toBe(false)
      expect(events.at(-1)).toEqual({ type: 'ramp', value: target })
    }
    expect(manager.gainOf('music')).toBeCloseTo(volumeToGain(20))
    expect(manager.gainOf('master')).toBe(0)
  })

  it('drops identical sounds re-triggered within a few milliseconds so bursts do not clip', async () => {
    const { ctx, manager, tick } = setup()
    manager.unlock()
    await manager.loading
    const before = ctx.started.length
    for (let i = 0; i < 20; i++) manager.play('click')
    expect(ctx.started.length - before).toBe(1)
    tick(RETRIGGER_MS)
    expect(manager.play('click')).toBe(true)
    expect(manager.play('confirm')).toBe(true)
    expect(ctx.started.length - before).toBe(3)
  })

  it('maps 0 and 100 to silence and full gain', () => {
    expect(volumeToGain(0)).toBe(0)
    expect(volumeToGain(100)).toBe(1)
    expect(volumeToGain(150)).toBe(1)
    expect(volumeToGain(-5)).toBe(0)
  })

  it('applies levels set before unlock once unlocked', () => {
    const { manager } = setup()
    manager.setLevels({ musicVolume: 0, sfxVolume: 100, muted: true })
    manager.unlock()
    expect(manager.gainOf('master')).toBe(0)
    expect(manager.gainOf('music')).toBe(0)
    expect(manager.gainOf('sfx')).toBe(1)
  })

  it('does not throw when files fail to load, warns once per file, and keeps working', async () => {
    const { manager, warn } = setup({ fail: true })
    expect(() => manager.unlock()).not.toThrow()
    await expect(manager.loading).resolves.toBeUndefined()
    expect(manager.play('click')).toBe(false)
    expect(manager.play('miss')).toBe(true)
    expect(() => manager.play('sink')).not.toThrow()
    const fileCount = new Set(Object.values(allFiles)).size
    expect(warn).toHaveBeenCalledTimes(fileCount)
  })

  it('does not throw when a file is missing from the manifest', async () => {
    const { manager, warn } = setup({ manifest: {} })
    manager.unlock()
    await manager.loading
    expect(() => manager.play('hit')).not.toThrow()
    expect(warn).toHaveBeenCalled()
  })

  it('handles browsers without Web Audio', () => {
    const warn = vi.fn()
    const manager = new AudioManager({ manifest: {}, createContext: () => null, warn })
    manager.unlock()
    expect(manager.play('click')).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('throttles the wind preview so gusts never stack', () => {
    const { ctx, manager, tick } = setup()
    manager.unlock()
    expect(manager.windPreview('music')).toBe(true)
    for (let i = 0; i < 20; i++) {
      tick(10)
      expect(manager.windPreview('music')).toBe(false)
    }
    tick(WIND_THROTTLE_MS)
    expect(manager.windPreview('sfx')).toBe(false) // previous gust still playing
    ctx.currentTime = 1
    expect(manager.windPreview('sfx')).toBe(true)
  })

  it('plays launch whoosh and all three impact sounds (hit, miss, rock) plus sink through sfx channel', async () => {
    const { ctx, manager } = setup()
    manager.unlock()
    await manager.loading
    for (const id of ['launch', 'hit', 'miss', 'rock', 'sink'] as const) {
      const before = ctx.started.length
      expect(manager.play(id)).toBe(true)
      expect(ctx.started.length).toBeGreaterThan(before)
    }
  })

  it('rock impact and launch whoosh still synthesize when audio files fail to load', async () => {
    const { manager } = setup({ fail: true })
    manager.unlock()
    await manager.loading
    expect(manager.play('launch')).toBe(true)
    expect(manager.play('rock')).toBe(true)
    expect(manager.play('miss')).toBe(true)
  })
})

describe('hit and sink audio', () => {
  /** Unlocked manager at full SFX volume, so a sound's peak bound is its own level. */
  async function loaded(levels = { musicVolume: 0, sfxVolume: 100, muted: false }) {
    const env = setup()
    env.manager.setLevels(levels)
    env.manager.unlock()
    await env.manager.loading
    const [master, , sfx] = env.ctx.gains
    const capture = (id: SoundId, at = env.ctx.currentTime): StartedSource[] => {
      env.ctx.currentTime = at
      const before = env.ctx.started.length
      expect(env.manager.play(id)).toBe(true)
      return env.ctx.started.slice(before)
    }
    return { ...env, master: master!, sfx: sfx!, capture }
  }

  const duration = (sources: readonly StartedSource[]) =>
    Math.max(...sources.map((s) => spanOf(s)[1])) - Math.min(...sources.map((s) => s.when))

  it('a hit layers two explosion files with a synthesized thump and debris tail', async () => {
    const { capture } = await loaded()
    const hit = capture('hit')
    expect(
      hit.filter((s) => s.kind === 'buffer' && !(s.buffer as { noise?: boolean }).noise),
    ).toHaveLength(2)
    expect(hit.filter((s) => s.kind === 'osc').length).toBeGreaterThanOrEqual(1)
    // Debris: several short noise bursts after the initial blast.
    expect(hit.filter((s) => s.when >= 0.2).length).toBeGreaterThanOrEqual(4)
    expect(duration(hit)).toBeCloseTo(HEAVY_EXPLOSION_SECONDS)
  })

  it('a hit lasts clearly longer than a miss or a rock shot (levels: e2e/audio-levels.spec.ts)', async () => {
    const { capture } = await loaded()
    const hit = capture('hit', 0)
    const miss = capture('miss', 10)
    const rock = capture('rock', 20)
    expect(duration(hit)).toBeGreaterThan(duration(miss) + 0.1)
    expect(duration(hit)).toBeGreaterThan(duration(rock) + 0.1)
  })

  it('the sinking sound is a long low rumble with pouring sand, not another explosion', async () => {
    const { capture } = await loaded()
    const sink = capture('sink')
    expect(sink.every((s) => s.kind === 'osc' || (s.buffer as { noise?: boolean }).noise)).toBe(
      true,
    )
    expect(sink.length).toBeGreaterThanOrEqual(3)
    expect(duration(sink)).toBeCloseTo(SAND_SINK_SECONDS)
  })

  it('a sinking hit plays the sink explosion, then the sinking sound once the explosion has ended', async () => {
    const { capture } = await loaded()
    expect(SINK_DELAY_MS / 1000).toBeGreaterThanOrEqual(SINK_EXPLOSION_SECONDS)
    const blast = capture('sinkExplosion', 0)
    const sink = capture('sink', SINK_DELAY_MS / 1000)
    const sinkStart = Math.min(...sink.map((s) => s.when))
    expect(Math.max(...blast.map((s) => spanOf(s)[1]))).toBeLessThanOrEqual(sinkStart)
  })

  it('the sink explosion is bigger than a hit: a deeper boom, a shockwave and a longer debris tail', async () => {
    const { ctx, capture } = await loaded()
    const hit = capture('hit', 0)
    const blast = capture('sinkExplosion', 10)
    expect(duration(blast)).toBeCloseTo(SINK_EXPLOSION_SECONDS)
    expect(duration(blast)).toBeGreaterThan(duration(hit) + 0.5)
    expect(blast.length).toBeGreaterThan(hit.length)
    // Debris keeps landing well after the hit's whole explosion has ended.
    expect(blast.filter((s) => s.when - 10 > HEAVY_EXPLOSION_SECONDS).length).toBeGreaterThan(2)
    const startHz = (sources: StartedSource[]) =>
      Math.min(
        ...sources
          .filter((s) => s.kind === 'osc')
          .map(
            (s) =>
              (s.node as unknown as { frequency: { events: { value: number }[] } }).frequency
                .events[0]!.value,
          ),
      )
    expect(startHz(blast)).toBeLessThan(startHz(hit))
    // One explosion file under it, played lower and slower so it is not the hit's sample.
    const files = blast.filter(
      (s) => s.kind === 'buffer' && !(s.buffer as { noise?: boolean }).noise,
    )
    expect(files).toHaveLength(1)
    expect(
      (files[0]!.node as unknown as { playbackRate: { value: number } }).playbackRate.value,
    ).toBeLessThan(1)
    expect(peakBound(ctx, blast, DECODED_FILE_PEAK)).toBeGreaterThan(0)
  })

  it('routes every layer of hit and sink through the SFX channel and the master gain', async () => {
    const { ctx, manager, master, sfx, capture } = await loaded({
      musicVolume: 50,
      sfxVolume: 50,
      muted: false,
    })
    const sources = [...capture('hit', 0), ...capture('sinkExplosion', 1), ...capture('sink', 3)]
    for (const s of sources) {
      const path = trace(ctx, s)?.path ?? []
      expect(path).toContain(sfx)
      expect(path).toContain(master)
    }
    expect(manager.gainOf('sfx')).toBeCloseTo(volumeToGain(50))
  })

  it.each([
    ['mute', { musicVolume: 60, sfxVolume: 100, muted: true }],
    ['SFX volume 0', { musicVolume: 60, sfxVolume: 0, muted: false }],
  ] as const)(
    '%s silences the hit, the sink explosion and the sinking sound',
    async (_name, levels) => {
      const { ctx, capture } = await loaded(levels)
      expect(peakBound(ctx, capture('hit', 0), DECODED_FILE_PEAK)).toBe(0)
      expect(peakBound(ctx, capture('sinkExplosion', 1), DECODED_FILE_PEAK)).toBe(0)
      expect(peakBound(ctx, capture('sink', 3), DECODED_FILE_PEAK)).toBe(0)
    },
  )

  it('muting between the explosion and the sinking sound silences the sinking sound', async () => {
    const { manager, master, capture } = await loaded()
    capture('sinkExplosion', 0)
    manager.setLevels({ musicVolume: 0, sfxVolume: 100, muted: true })
    expect(manager.gainOf('master')).toBe(0)
    expect(master.gain.events.at(-1)).toEqual({ type: 'ramp', value: 0 })
    const sink = capture('sink', SINK_DELAY_MS / 1000)
    expect(sink.length).toBeGreaterThan(0)
  })

  it('rapid hits never stack: bursts are dropped and a retrigger fades out the explosion still playing', async () => {
    const { ctx, manager, tick, capture } = await loaded()
    const first = capture('hit', 0)
    const voiceOf = (sources: StartedSource[]) => trace(ctx, sources[0]!)!.path.at(-4)
    const firstVoice = trace(ctx, first[0]!)!.path
    for (let i = 0; i < 10; i++) expect(manager.play('hit')).toBe(false)
    tick(RETRIGGER_MS)
    const second = capture('hit', 0.3)
    // The first explosion's voice gain fades to silence over CHOKE_SECONDS.
    const voices = ctx.gains.filter((g) => firstVoice.includes(g))
    const chokedVoice = voices.find((g) => g.gain.events.at(-1)?.value === 0)
    expect(chokedVoice).toBeDefined()
    expect(CHOKE_SECONDS).toBeLessThanOrEqual(0.05)
    expect(voiceOf(second)).not.toBe(voiceOf(first))
  })

  it('a hit long after the previous one has ended does not touch the old voice', async () => {
    const { ctx, tick, capture } = await loaded()
    const first = capture('hit', 0)
    const path = trace(ctx, first[0]!)!.path
    const voices = ctx.gains.filter((g) => path.includes(g))
    const before = voices.map((g) => g.gain.events.length)
    tick(2000)
    capture('hit', HEAVY_EXPLOSION_SECONDS + 0.1)
    expect(voices.map((g) => g.gain.events.length)).toEqual(before)
  })
})
