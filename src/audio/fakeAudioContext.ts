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

class FakeNode {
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
  started: { kind: string; buffer?: unknown }[] = []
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
  private source(kind: string) {
    const started = this.started
    const node = Object.assign(new FakeNode(), {
      buffer: undefined as unknown,
      loop: false,
      type: 'sine',
      frequency: new FakeParam(440),
      detune: new FakeParam(0),
      start() {
        started.push({ kind, buffer: node.buffer })
      },
      stop() {},
    })
    return node
  }
  createBufferSource() {
    return this.source('buffer')
  }
  createOscillator() {
    return this.source('osc')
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
    return { getChannelData: () => data, length }
  }
  decodeAudioData(data: ArrayBuffer) {
    return Promise.resolve({ decoded: data.byteLength })
  }
}

export const asContext = (fake: FakeAudioContext) => fake as unknown as AudioContext
