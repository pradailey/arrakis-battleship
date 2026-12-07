/**
 * Sounds generated in code with the Web Audio API. They carry no copyright and need no files.
 * Every function schedules its nodes on `ctx` and connects them to `out`.
 */
export type Synth = (ctx: BaseAudioContext, out: AudioNode, when?: number) => void

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>()

/** Four seconds of white noise, cached per context. Loops gaplessly via AudioBufferSourceNode.loop. */
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseCache.get(ctx)
  if (cached) return cached
  const length = Math.floor(ctx.sampleRate * 4)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
  noiseCache.set(ctx, buffer)
  return buffer
}

function noise(ctx: BaseAudioContext, loop = false): AudioBufferSourceNode {
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(ctx)
  src.loop = loop
  return src
}

function envelope(
  ctx: BaseAudioContext,
  t: number,
  peak: number,
  attack: number,
  release: number,
): GainNode {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release)
  return g
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.7) {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  return f
}

/** Short wind gust used as the volume slider preview. Fades in and out. */
export const WIND_GUST_SECONDS = 0.8
export const windGust: Synth = (ctx, out, when = ctx.currentTime) => {
  const src = noise(ctx)
  const bp = filter(ctx, 'bandpass', 450, 0.9)
  bp.frequency.setValueAtTime(350, when)
  bp.frequency.exponentialRampToValueAtTime(950, when + 0.35)
  bp.frequency.exponentialRampToValueAtTime(500, when + WIND_GUST_SECONDS)
  const env = envelope(ctx, when, 0.6, 0.25, WIND_GUST_SECONDS - 0.25)
  src.connect(bp).connect(env).connect(out)
  src.start(when, Math.random() * 3)
  src.stop(when + WIND_GUST_SECONDS + 0.05)
}

/** Launch whoosh: rising then falling filtered noise sweep with a brief rocket ignition tail. */
export const launchWhoosh: Synth = (ctx, out, when = ctx.currentTime) => {
  const src = noise(ctx)
  const bp = filter(ctx, 'bandpass', 400, 1.4)
  bp.frequency.setValueAtTime(320, when)
  bp.frequency.exponentialRampToValueAtTime(1500, when + 0.14)
  bp.frequency.exponentialRampToValueAtTime(480, when + 0.42)
  const env = envelope(ctx, when, 0.45, 0.03, 0.39)
  src.connect(bp).connect(env).connect(out)
  src.start(when, Math.random() * 2.5)
  src.stop(when + 0.48)

  const tail = ctx.createOscillator()
  tail.type = 'sawtooth'
  tail.frequency.setValueAtTime(240, when)
  tail.frequency.exponentialRampToValueAtTime(95, when + 0.32)
  const lp = filter(ctx, 'lowpass', 520, 0.8)
  const tEnv = envelope(ctx, when, 0.14, 0.015, 0.3)
  tail.connect(lp).connect(tEnv).connect(out)
  tail.start(when)
  tail.stop(when + 0.35)
}

/** Miss: "Shifting sands". A soft hiss with a muffled thud. */
export const sandHiss: Synth = (ctx, out, when = ctx.currentTime) => {
  const src = noise(ctx)
  const hp = filter(ctx, 'bandpass', 2500, 0.6)
  const env = envelope(ctx, when, 0.35, 0.03, 0.55)
  src.connect(hp).connect(env).connect(out)
  src.start(when, Math.random() * 3)
  src.stop(when + 0.7)

  const thud = ctx.createOscillator()
  thud.type = 'sine'
  thud.frequency.setValueAtTime(120, when)
  thud.frequency.exponentialRampToValueAtTime(45, when + 0.2)
  const tEnv = envelope(ctx, when, 0.4, 0.005, 0.25)
  thud.connect(tEnv).connect(out)
  thud.start(when)
  thud.stop(when + 0.3)
}

/** Rock impact: sharp stone crack followed by brief tumbling rock debris clicks. */
export const rockCrack: Synth = (ctx, out, when = ctx.currentTime) => {
  const crack = noise(ctx)
  const hp = filter(ctx, 'bandpass', 2200, 1.1)
  hp.frequency.setValueAtTime(3200, when)
  hp.frequency.exponentialRampToValueAtTime(900, when + 0.14)
  const crackEnv = envelope(ctx, when, 0.65, 0.004, 0.14)
  crack.connect(hp).connect(crackEnv).connect(out)
  crack.start(when, Math.random() * 2.5)
  crack.stop(when + 0.18)

  const snap = ctx.createOscillator()
  snap.type = 'triangle'
  snap.frequency.setValueAtTime(440, when)
  snap.frequency.exponentialRampToValueAtTime(115, when + 0.08)
  const snapEnv = envelope(ctx, when, 0.55, 0.003, 0.09)
  snap.connect(snapEnv).connect(out)
  snap.start(when)
  snap.stop(when + 0.12)

  // Scattered debris chips bouncing after the fracture.
  const chips: readonly [number, number, number][] = [
    [0.055, 2600, 0.28],
    [0.115, 1950, 0.22],
    [0.18, 1500, 0.16],
  ]
  for (const [offset, freq, peak] of chips) {
    const t = when + offset
    const chip = noise(ctx)
    const bp = filter(ctx, 'bandpass', freq, 2.2)
    const cEnv = envelope(ctx, t, peak, 0.003, 0.05)
    chip.connect(bp).connect(cEnv).connect(out)
    chip.start(t, Math.random() * 2.5)
    chip.stop(t + 0.07)
  }
}

/** Sand pouring after a ship sinks. Layered with a low explosion file. */
export const sandPour: Synth = (ctx, out, when = ctx.currentTime) => {
  const src = noise(ctx)
  const bp = filter(ctx, 'bandpass', 1800, 0.5)
  bp.frequency.setValueAtTime(2200, when)
  bp.frequency.exponentialRampToValueAtTime(700, when + 1.6)
  const env = envelope(ctx, when, 0.3, 0.3, 1.4)
  src.connect(bp).connect(env).connect(out)
  src.start(when, Math.random() * 2)
  src.stop(when + 1.8)
}

/** Worm warning: a low pulsing sub-bass. */
export const wormWarning: Synth = (ctx, out, when = ctx.currentTime) => {
  const duration = 1.8
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = 48
  const over = ctx.createOscillator()
  over.type = 'triangle'
  over.frequency.value = 96
  const overGain = ctx.createGain()
  overGain.gain.value = 0.25
  const pulse = ctx.createGain()
  pulse.gain.setValueAtTime(0.0001, when)
  for (let i = 0; i < 4; i++) {
    const t = when + i * 0.45
    pulse.gain.setValueAtTime(0.0001, t)
    pulse.gain.exponentialRampToValueAtTime(0.9, t + 0.12)
    pulse.gain.exponentialRampToValueAtTime(0.0001, t + 0.42)
  }
  osc.connect(pulse)
  over.connect(overGain).connect(pulse)
  pulse.connect(out)
  osc.start(when)
  over.start(when)
  osc.stop(when + duration)
  over.stop(when + duration)
}

/** Worm attack: a deep rumble with a long tail. */
export const wormAttack: Synth = (ctx, out, when = ctx.currentTime) => {
  const duration = 3
  const src = noise(ctx)
  const lp = filter(ctx, 'lowpass', 220, 1.2)
  lp.frequency.setValueAtTime(500, when)
  lp.frequency.exponentialRampToValueAtTime(90, when + duration)
  const env = envelope(ctx, when, 0.9, 0.15, duration - 0.15)
  src.connect(lp).connect(env).connect(out)
  src.start(when, Math.random() * 1)
  src.stop(when + duration + 0.05)

  const sub = ctx.createOscillator()
  sub.type = 'sine'
  sub.frequency.setValueAtTime(60, when)
  sub.frequency.exponentialRampToValueAtTime(28, when + duration)
  const subEnv = envelope(ctx, when, 0.7, 0.1, duration - 0.1)
  sub.connect(subEnv).connect(out)
  sub.start(when)
  sub.stop(when + duration + 0.05)
}

function arpeggio(notes: readonly number[], step: number, type: OscillatorType): Synth {
  return (ctx, out, when = ctx.currentTime) => {
    notes.forEach((freq, i) => {
      const t = when + i * step
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.value = freq
      const env = envelope(ctx, t, 0.35, 0.02, i === notes.length - 1 ? 1.2 : step * 1.6)
      osc.connect(env).connect(out)
      osc.start(t)
      osc.stop(t + 1.4)
    })
  }
}

/** Win: rising phrygian-flavoured arpeggio. Lose: falling minor line. */
export const winJingle = arpeggio([293.66, 311.13, 369.99, 440, 587.33], 0.14, 'triangle')
export const loseJingle = arpeggio([392, 349.23, 311.13, 233.08, 146.83], 0.22, 'sine')

/**
 * Ambient bed: looping filtered wind plus a low drone. Returns a stop function.
 * The noise loop is a single AudioBuffer with loop=true, so it repeats without gaps.
 */
export function startAmbientBed(ctx: BaseAudioContext, out: AudioNode): () => void {
  const t = ctx.currentTime
  const bed = ctx.createGain()
  bed.gain.setValueAtTime(0.0001, t)
  bed.gain.exponentialRampToValueAtTime(1, t + 3)
  bed.connect(out)

  const wind = noise(ctx, true)
  const windFilter = filter(ctx, 'lowpass', 420, 0.8)
  const windGain = ctx.createGain()
  windGain.gain.value = 0.35
  const windLfo = ctx.createOscillator()
  windLfo.frequency.value = 0.07
  const windLfoDepth = ctx.createGain()
  windLfoDepth.gain.value = 260
  windLfo.connect(windLfoDepth).connect(windFilter.frequency)
  wind.connect(windFilter).connect(windGain).connect(bed)

  const drone = ctx.createGain()
  drone.gain.value = 0.12
  const droneFilter = filter(ctx, 'lowpass', 320, 0.5)
  drone.connect(droneFilter).connect(bed)
  const tremolo = ctx.createOscillator()
  tremolo.frequency.value = 0.11
  const tremoloDepth = ctx.createGain()
  tremoloDepth.gain.value = 0.05
  tremolo.connect(tremoloDepth).connect(drone.gain)
  const voices = [55, 82.41, 110.3].map((freq, i) => {
    const osc = ctx.createOscillator()
    osc.type = i === 2 ? 'triangle' : 'sine'
    osc.frequency.value = freq
    osc.detune.value = i * 4
    osc.connect(drone)
    return osc
  })

  const sources = [wind, windLfo, tremolo, ...voices]
  sources.forEach((s) => s.start(t))
  return () => {
    const now = ctx.currentTime
    bed.gain.cancelScheduledValues(now)
    bed.gain.setTargetAtTime(0.0001, now, 0.3)
    sources.forEach((s) => s.stop(now + 1.5))
  }
}
