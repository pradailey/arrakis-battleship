import type { Synth } from './synth'
import {
  artilleryThump,
  HEAVY_EXPLOSION_SECONDS,
  heavyExplosion,
  LASGUN_CHARGE_SECONDS,
  LASGUN_SWEEP_SECONDS,
  lasgunCharge,
  lasgunSizzle,
  lasgunSweep,
  launchWhoosh,
  loseJingle,
  maulaClick,
  POWER_STINGER_SECONDS,
  powerStinger,
  powerUnlockedChime,
  rockCrack,
  SAND_SINK_SECONDS,
  SINK_EXPLOSION_SECONDS,
  sandHiss,
  sandSink,
  sinkBlast,
  startAmbientBed,
  THUMPER_IMPACT_SECONDS,
  THUMPER_PULSE_SECONDS,
  thumperImpact,
  thumperPulse,
  thumperRoar,
  WIND_GUST_SECONDS,
  windGust,
  winJingle,
  WORM_APPROACH_SECONDS,
  wormApproach,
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
  | 'maulaLaunch'
  | 'artilleryLaunch'
  | 'powerUnlocked'
  | 'powerStinger'
  | 'thumperPulse'
  | 'thumperRoar'
  | 'thumperImpact'
  | 'lasgunCharge'
  | 'lasgunSweep'
  | 'lasgunSizzle'
  | 'hit'
  | 'miss'
  | 'rock'
  | 'sinkExplosion'
  | 'sink'
  | 'wormWarning'
  | 'wormApproach'
  | 'wormAttack'
  | 'win'
  | 'lose'

export type Channel = 'music' | 'sfx'

/** File name (without extension) to URL. */
export type AudioManifest = Readonly<Record<string, string>>

export type FileLayer = {
  readonly file: string
  readonly gain?: number
  /** Linear fade to silence between these two offsets (seconds), then the file stops. */
  readonly fadeOut?: readonly [number, number]
  /** Playback rate: below 1 plays the file lower and longer. */
  readonly rate?: number
}

export type Recipe = {
  readonly files?: readonly FileLayer[]
  readonly synth?: Synth
  readonly synthDelay?: number
  /** Level of the whole sound, applied after its layers are mixed. */
  readonly gain?: number
  /** Seconds until every layer has stopped. A retrigger fades out the instance still playing. */
  readonly choke?: number
}

/**
 * Conservative peak of a decoded Kenney file. The explosions are mastered to full scale (ffmpeg's
 * decoder overshoots to +2 dBFS), so they leave no headroom for other layers at full gain.
 */
export const DECODED_FILE_PEAK = 1.26

/** Seconds a choked sound takes to fade out when the same sound starts again. */
export const CHOKE_SECONDS = 0.03

export const RECIPES: Readonly<Record<SoundId, Recipe>> = {
  click: { files: [{ file: 'click_001' }] },
  confirm: { files: [{ file: 'confirmation_001' }] },
  back: { files: [{ file: 'back_001' }] },
  tick: { files: [{ file: 'drop_001' }] },
  error: { files: [{ file: 'error_001' }] },
  launch: { files: [{ file: 'thrusterFire_000', gain: 0.45 }], synth: launchWhoosh },
  maulaLaunch: { synth: maulaClick },
  artilleryLaunch: { files: [{ file: 'thrusterFire_000', gain: 0.3 }], synth: artilleryThump },
  powerUnlocked: { synth: powerUnlockedChime },
  powerStinger: { synth: powerStinger, choke: POWER_STINGER_SECONDS },
  thumperPulse: { synth: thumperPulse, choke: THUMPER_PULSE_SECONDS + 0.3 },
  thumperRoar: { synth: thumperRoar, gain: 0.9 },
  thumperImpact: { synth: thumperImpact, choke: THUMPER_IMPACT_SECONDS },
  lasgunCharge: { synth: lasgunCharge, choke: LASGUN_CHARGE_SECONDS + 0.1 },
  lasgunSweep: { synth: lasgunSweep, choke: LASGUN_SWEEP_SECONDS + 0.05 },
  lasgunSizzle: { synth: lasgunSizzle },
  hit: {
    files: [
      { file: 'lowFrequency_explosion_001', gain: 0.5, fadeOut: [0.6, 0.88] },
      { file: 'lowFrequency_explosion_000', gain: 0.6, fadeOut: [0.55, 0.88] },
    ],
    synth: heavyExplosion,
    gain: 0.71,
    choke: HEAVY_EXPLOSION_SECONDS,
  },
  miss: { synth: sandHiss },
  rock: { synth: rockCrack },
  sinkExplosion: {
    files: [{ file: 'lowFrequency_explosion_000', gain: 0.55, rate: 0.6, fadeOut: [1.1, 1.55] }],
    synth: sinkBlast,
    gain: 1.35,
    choke: SINK_EXPLOSION_SECONDS,
  },
  sink: { synth: sandSink, gain: 1.6, choke: SAND_SINK_SECONDS },
  wormWarning: { synth: wormWarning },
  wormApproach: { synth: wormApproach, choke: WORM_APPROACH_SECONDS },
  wormAttack: { synth: wormAttack, gain: 0.9 },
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
  private voices = new Map<SoundId, { gain: GainNode; until: number }>()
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
    this.master.connect(this.createLimiter(ctx)).connect(ctx.destination)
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
      const when = ctx.currentTime
      const voice = this.voiceFor(id, recipe, out, when)
      for (const layer of recipe.files ?? []) {
        played = this.playBuffer(layer, voice, when) || played
      }
      if (recipe.synth) {
        recipe.synth(ctx, voice, when + (recipe.synthDelay ?? 0))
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

  /** Hard-knee limiter after the master gain: a last guard against overlapping sounds clipping. */
  private createLimiter(ctx: AudioContext): AudioNode {
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -1
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.002
    limiter.release.value = 0.2
    return limiter
  }

  /**
   * The node a sound's layers connect to. Sounds with a level or a choke time get their own gain
   * node; a choked sound fades out its previous instance so long tails never stack up.
   */
  private voiceFor(id: SoundId, recipe: Recipe, out: AudioNode, when: number): AudioNode {
    const ctx = this.ctx
    const level = recipe.gain ?? 1
    if (!ctx || (level === 1 && recipe.choke === undefined)) return out
    const voice = ctx.createGain()
    voice.gain.value = level
    voice.connect(out)
    if (recipe.choke !== undefined) {
      const previous = this.voices.get(id)
      if (previous && previous.until > when) {
        const param = previous.gain.gain
        param.cancelScheduledValues(when)
        param.setValueAtTime(param.value, when)
        param.linearRampToValueAtTime(0, when + CHOKE_SECONDS)
      }
      this.voices.set(id, { gain: voice, until: when + recipe.choke })
    }
    return voice
  }

  private playBuffer(layer: FileLayer, out: AudioNode, when: number): boolean {
    const ctx = this.ctx
    const buffer = this.buffers.get(layer.file)
    if (!ctx || !buffer) return false
    const src = ctx.createBufferSource()
    src.buffer = buffer
    if (layer.rate !== undefined) src.playbackRate.value = layer.rate
    const gain = layer.gain ?? 1
    if (gain === 1 && !layer.fadeOut) {
      src.connect(out)
    } else {
      const g = ctx.createGain()
      g.gain.value = gain
      if (layer.fadeOut) {
        const [from, to] = layer.fadeOut
        g.gain.setValueAtTime(gain, when + from)
        g.gain.linearRampToValueAtTime(0, when + to)
      }
      src.connect(g).connect(out)
    }
    src.start(when)
    if (layer.fadeOut) src.stop(when + layer.fadeOut[1])
    return true
  }

  private async loadAll(): Promise<void> {
    const ctx = this.ctx
    if (!ctx) return
    const needed = new Set(
      Object.values(RECIPES).flatMap((r) => (r.files ?? []).map((layer) => layer.file)),
    )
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
