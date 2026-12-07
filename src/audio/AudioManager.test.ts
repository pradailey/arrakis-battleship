import { describe, expect, it, vi } from 'vitest'
import { AudioManager, RECIPES, RETRIGGER_MS, volumeToGain, WIND_THROTTLE_MS } from './AudioManager'
import { asContext, FakeAudioContext } from './fakeAudioContext'

const allFiles = Object.fromEntries(
  Object.values(RECIPES).flatMap((r) => (r.file ? [[r.file, `/audio/${r.file}.mp3`]] : [])),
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
