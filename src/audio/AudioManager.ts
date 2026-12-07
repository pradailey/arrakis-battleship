import type { Synth } from './synth'
import {
  launchWhoosh,
  loseJingle,
  rockCrack,
  sandHiss,
  sandPour,
  startAmbientBed,
  WIND_GUST_SECONDS,
  windGust,
  winJingle,
  wormAttack,
  wormWarning,
} from './synth'

export type SoundId =
  | 'click'
  | 'confirm'
  | 'back'
  | 'tick'
  | 'error'
  | 'launch'
  | 'hit'
  | 'miss'
  | 'rock'
  | 'sink'
  | 'wormWarning'
  | 'wormAttack'
  | 'win'
  | 'lose'

export type Channel = 'music' | 'sfx'

/** File name (without extension) to URL. */
export type AudioManifest = Readonly<Record<string, string>>

type Recipe = { file?: string; synth?: Synth; synthDelay?: number; gain?: number }

export const RECIPES: Readonly<Record<SoundId, Recipe>> = {
  click: { file: 'click_001' },
  confirm: { file: 'confirmation_001' },
  back: { file: 'back_001' },
  tick: { file: 'drop_001' },
  error: { file: 'error_001' },
  launch: { file: 'thrusterFire_000', synth: launchWhoosh, gain: 0.45 },
  hit: { file: 'lowFrequency_explosion_000' },
  miss: { synth: sandHiss },
  rock: { synth: rockCrack },
  sink: { file: 'lowFrequency_explosion_001', synth: sandPour, synthDelay: 0.25 },
  wormWarning: { synth: wormWarning },
  wormAttack: { synth: wormAttack },
  win: { synth: winJingle },
  lose: { synth: loseJingle },
}

export type AudioLevels = { musicVolume: number; sfxVolume: number; muted: boolean }

export type AudioManagerOptions = {
  manifest: AudioManifest
  createContext?: () => AudioContext | null
  fetchArrayBuffer?: (url: string) => Promise<ArrayBuffer>
  now?: () => number
  warn?: (message: string) => void
}

/** Perceptual curve: slider 0-100 to gain 0-1. */
export const volumeToGain = (volume: number): number => {
  const v = Math.min(100, Math.max(0, volume)) / 100
  return v * v
}

export const WIND_THROTTLE_MS = 300
/** Identical sounds closer together than this would stack in phase and clip. */
export const RETRIGGER_MS = 45
const RAMP_SECONDS = 0.04

function defaultContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  return Ctor ? new Ctor() : null
}

async function defaultFetch(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.arrayBuffer()
}

export class AudioManager {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private channels: Partial<Record<Channel, GainNode>> = {}
  private buffers = new Map<string, AudioBuffer>()
  private stopAmbient: (() => void) | null = null
  private windBusyUntil = 0
  private lastWindAt = -Infinity
  private warned = new Set<string>()
  private lastPlayed = new Map<SoundId, number>()
  private levels: AudioLevels = { musicVolume: 60, sfxVolume: 80, muted: false }
  private targets = new Map<GainNode, number>()
  private readonly opts: Required<AudioManagerOptions>
  loading: Promise<void> = Promise.resolve()

  constructor(options: AudioManagerOptions) {
    this.opts = {
      createContext: defaultContext,
      fetchArrayBuffer: defaultFetch,
      now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
      warn: (m) => console.warn(m),
      ...options,
    }
  }

  get unlocked(): boolean {
    return this.ctx !== null
  }

  /** Must be called from a user gesture. Safe to call many times. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined)
      return
    }
    let ctx: AudioContext | null
    try {
      ctx = this.opts.createContext()
    } catch (err) {
      this.warnOnce('context', `Audio unavailable: ${String(err)}`)
      return
    }
    if (!ctx) {
      this.warnOnce('context', 'Audio unavailable: Web Audio API not supported')
      return
    }
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.connect(ctx.destination)
    for (const ch of ['music', 'sfx'] as const) {
      const g = ctx.createGain()
      g.connect(this.master)
      this.channels[ch] = g
    }
    this.applyLevels(true)
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
    this.loading = this.loadAll()
    this.startAmbient()
  }

  setLevels(levels: AudioLevels): void {
    this.levels = { ...levels }
    this.applyLevels(false)
  }

  getLevels(): AudioLevels {
    return { ...this.levels }
  }

  /** Current target gain of a node, for tests and the UI. */
  gainOf(node: 'master' | Channel): number | null {
    const g = node === 'master' ? this.master : this.channels[node]
    return g ? (this.targets.get(g) ?? g.gain.value) : null
  }

  /** Plays a sound. Returns false (and does nothing) before unlock. */
  play(id: SoundId): boolean {
    const ctx = this.ctx
    const out = this.channels.sfx
    if (!ctx || !out) return false
    const now = this.opts.now()
    if (now - (this.lastPlayed.get(id) ?? -Infinity) < RETRIGGER_MS) return false
    this.lastPlayed.set(id, now)
    const recipe = RECIPES[id]
    let played = false
    try {
      if (recipe.file) played = this.playBuffer(recipe.file, out, recipe.gain ?? 1) || played
      if (recipe.synth) {
        recipe.synth(ctx, out, ctx.currentTime + (recipe.synthDelay ?? 0))
        played = true
      }
    } catch (err) {
      this.warnOnce(`play:${id}`, `Could not play "${id}": ${String(err)}`)
    }
    return played
  }

  /** Wind gust preview while a volume slider is dragged. Never overlaps itself. */
  windPreview(channel: Channel): boolean {
    const ctx = this.ctx
    const out = this.channels[channel]
    if (!ctx || !out) return false
    const now = this.opts.now()
    if (now - this.lastWindAt < WIND_THROTTLE_MS || ctx.currentTime < this.windBusyUntil) {
      return false
    }
    this.lastWindAt = now
    this.windBusyUntil = ctx.currentTime + WIND_GUST_SECONDS
    try {
      windGust(ctx, out, ctx.currentTime)
    } catch (err) {
      this.warnOnce('wind', `Could not play wind preview: ${String(err)}`)
      return false
    }
    return true
  }

  /** Starts the ambient loop once. Later calls do nothing, so screen changes never restart it. */
  startAmbient(): void {
    const ctx = this.ctx
    const out = this.channels.music
    if (!ctx || !out || this.stopAmbient) return
    try {
      this.stopAmbient = startAmbientBed(ctx, out)
    } catch (err) {
      this.warnOnce('ambient', `Could not start ambient audio: ${String(err)}`)
    }
  }

  get ambientPlaying(): boolean {
    return this.stopAmbient !== null
  }

  private applyLevels(immediate: boolean): void {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const targets: [GainNode | undefined, number][] = [
      [this.master, this.levels.muted ? 0 : 1],
      [this.channels.music, volumeToGain(this.levels.musicVolume)],
      [this.channels.sfx, volumeToGain(this.levels.sfxVolume)],
    ]
    for (const [node, value] of targets) {
      if (!node) continue
      this.targets.set(node, value)
      const param = node.gain
      if (immediate) {
        param.value = value
        continue
      }
      // Short ramp avoids zipper noise and clicks when sliders move quickly.
      param.cancelScheduledValues(ctx.currentTime)
      param.setValueAtTime(param.value, ctx.currentTime)
      param.linearRampToValueAtTime(value, ctx.currentTime + RAMP_SECONDS)
    }
  }

  private playBuffer(name: string, out: AudioNode, gain: number): boolean {
    const ctx = this.ctx
    const buffer = this.buffers.get(name)
    if (!ctx || !buffer) return false
    const src = ctx.createBufferSource()
    src.buffer = buffer
    if (gain === 1) {
      src.connect(out)
    } else {
      const g = ctx.createGain()
      g.gain.value = gain
      src.connect(g).connect(out)
    }
    src.start()
    return true
  }

  private async loadAll(): Promise<void> {
    const ctx = this.ctx
    if (!ctx) return
    const needed = new Set(Object.values(RECIPES).flatMap((r) => (r.file ? [r.file] : [])))
    await Promise.all(
      [...needed].map(async (name) => {
        const url = this.opts.manifest[name]
        if (!url) {
          this.warnOnce(`missing:${name}`, `Sound file "${name}" is not in the manifest; skipping`)
          return
        }
        try {
          const data = await this.opts.fetchArrayBuffer(url)
          this.buffers.set(name, await ctx.decodeAudioData(data))
        } catch (err) {
          this.warnOnce(
            `load:${name}`,
            `Sound file "${name}" failed to load (${String(err)}); skipping`,
          )
        }
      }),
    )
  }

  private warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) return
    this.warned.add(key)
    this.opts.warn(`[audio] ${message}`)
  }
}
