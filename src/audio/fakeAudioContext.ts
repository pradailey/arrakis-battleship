/** Minimal Web Audio stand-in for unit tests. Records created nodes and started sources. */
export class FakeParam {
  private current: number
  /** Automation calls in order, and writes to `.value` (which cancel ramps in real browsers). */
  events: { type: 'set' | 'setAt' | 'ramp' | 'value'; value: number }[] = []
  constructor(value = 1) {
    this.current = value
  }
  get value() {
    return this.current
  }
  set value(v: number) {
    this.current = v
    this.events.push({ type: 'value', value: v })
  }
  setValueAtTime(v: number) {
    this.current = v
    this.events.push({ type: 'setAt', value: v })
    return this
  }
  linearRampToValueAtTime(v: number) {
    this.current = v
    this.events.push({ type: 'ramp', value: v })
    return this
  }
  exponentialRampToValueAtTime(v: number) {
    this.value = v
    return this
  }
  setTargetAtTime(v: number) {
    this.value = v
    return this
  }
  cancelScheduledValues() {
    return this
  }
}

export class FakeNode {
  connections: unknown[] = []
  connect<T>(target: T): T {
    this.connections.push(target)
    return target
  }
  disconnect() {
    this.connections = []
  }
}

export class FakeAudioContext {
  state: AudioContextState = 'suspended'
  currentTime = 0
  sampleRate = 8000
  destination = new FakeNode()
  started: StartedSource[] = []
  gains: { gain: FakeParam }[] = []
  resumed = 0

  resume() {
    this.resumed++
    this.state = 'running'
    return Promise.resolve()
  }
  createGain() {
    const node = Object.assign(new FakeNode(), { gain: new FakeParam(1) })
    this.gains.push(node)
    return node
  }
  private source(kind: 'buffer' | 'osc') {
    const started = this.started
    const record: StartedSource = { kind, node: new FakeNode(), when: 0 }
    const node = Object.assign(record.node, {
      buffer: undefined as unknown,
      loop: false,
      type: 'sine',
      frequency: new FakeParam(440),
      detune: new FakeParam(0),
      playbackRate: new FakeParam(1),
      start(when = 0) {
        record.buffer = node.buffer
        record.when = when
        started.push(record)
      },
      stop(when = 0) {
        record.stop = when
      },
    })
    return node
  }
  createBufferSource() {
    return this.source('buffer')
  }
  createOscillator() {
    return this.source('osc')
  }
  createDynamicsCompressor() {
    return Object.assign(new FakeNode(), {
      threshold: new FakeParam(-24),
      knee: new FakeParam(30),
      ratio: new FakeParam(12),
      attack: new FakeParam(0.003),
      release: new FakeParam(0.25),
    })
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), {
      type: 'lowpass',
      frequency: new FakeParam(350),
      Q: new FakeParam(1),
    })
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length)
    return { getChannelData: () => data, length, duration: length / this.sampleRate, noise: true }
  }
  /** Decoded files report this length in seconds. */
  decodedDuration = 2.04
  decodeAudioData(data: ArrayBuffer) {
    return Promise.resolve({ decoded: data.byteLength, duration: this.decodedDuration })
  }
}

export type StartedSource = {
  kind: 'buffer' | 'osc'
  node: FakeNode
  when: number
  stop?: number
  buffer?: unknown
}

type Traced = { gain: number; path: readonly unknown[] }

const highestGain = (param: FakeParam) =>
  param.events.length > 0 ? Math.max(...param.events.map((e) => e.value)) : param.value

/**
 * Follows a source's connections to the destination. `gain` is the most the chain can amplify the
 * source: the highest value each gain node ever takes, times the resonance peak of each low- or
 * high-pass filter (Q is in dB for those; band-pass filters peak at unity).
 */
export function trace(ctx: FakeAudioContext, source: StartedSource): Traced | null {
  const path: unknown[] = []
  let gain = 1
  let node: unknown = source.node
  while (node !== ctx.destination) {
    const n = node as FakeNode & {
      gain?: FakeParam
      type?: string
      Q?: FakeParam
      frequency?: FakeParam
    }
    path.push(n)
    if (n.gain instanceof FakeParam) gain *= highestGain(n.gain)
    if (n.Q && (n.type === 'lowpass' || n.type === 'highpass')) {
      gain *= 10 ** (Math.max(0, highestGain(n.Q)) / 20)
    }
    const next = n.connections.find((c) => c instanceof FakeNode || c === ctx.destination)
    if (!next) return null
    node = next
  }
  return { gain, path }
}

/** Start and end time of a started source. Sources that never stop last as long as their buffer. */
export function spanOf(source: StartedSource): [number, number] {
  const length = (source.buffer as { duration?: number } | undefined)?.duration ?? Infinity
  return [source.when, source.stop ?? source.when + length]
}

/**
 * Upper bound on the output sample of a group of sources: at every moment, the sum of each
 * sounding source's peak amplitude times its chain gain. Noise and oscillators peak at 1, decoded
 * files at `filePeak`. Real sounds peak lower, because layers never line up perfectly in phase.
 */
export function peakBound(
  ctx: FakeAudioContext,
  sources: readonly StartedSource[],
  filePeak: number,
): number {
  const parts = sources.flatMap((s) => {
    const t = trace(ctx, s)
    if (!t) return []
    const isFile = s.kind === 'buffer' && !(s.buffer as { noise?: boolean } | undefined)?.noise
    const [from, to] = spanOf(s)
    return [{ from, to, peak: t.gain * (isFile ? filePeak : 1) }]
  })
  return Math.max(
    0,
    ...parts.map(({ from }) =>
      parts.filter((p) => p.from <= from && p.to > from).reduce((sum, p) => sum + p.peak, 0),
    ),
  )
}

export const asContext = (fake: FakeAudioContext) => fake as unknown as AudioContext
