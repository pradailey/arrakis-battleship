import { describe, expect, it } from 'vitest'
import type { GameEvent } from './game'
import type { PlacedShip } from './types'
import { advanceQueue, createShotQueue, enqueueEvents } from './shotQueue'
import type { ShotQueueItem, ShotQueueState } from './shotQueue'
import {
  createSinkFlashQueue,
  enqueueSinkFlashes,
  finishSinkFlash,
  isSinkMoment,
  showNextSinkFlash,
  sinkFlashesFor,
  sinkFlashText,
} from './sinkFlash'
import type { SinkFlashQueue } from './sinkFlash'

const ship = (id: string, name: string, size: number, r: number): PlacedShip => ({
  id,
  name,
  size,
  origin: { r, c: 0 },
  orientation: 'h',
})
const crawler = ship('sandcrawler', 'Sandcrawler', 5, 0)
const harvA = ship('harvester-a', 'Spice Harvester', 3, 2)
const harvB = ship('harvester-b', 'Spice Harvester', 3, 4)

/** Every flash each board gets while the queue plays `events` to the end. */
function flashesWhilePlaying(events: readonly GameEvent[]) {
  const shown: Record<'ai' | 'player', string[]> = { ai: [], player: [] }
  let q: ShotQueueState = enqueueEvents(createShotQueue(), events).state
  let prev: ShotQueueItem | null = null
  while (q.active) {
    if (q.active !== prev) {
      for (const side of ['ai', 'player'] as const) {
        shown[side].push(...sinkFlashesFor(q.active, side).map((f) => f.text))
      }
    }
    prev = q.active
    q = advanceQueue(q).state
  }
  return shown
}

describe('sink flash text', () => {
  it('names the ship in capitals', () => {
    expect(sinkFlashText('Sandcrawler')).toBe('SANDCRAWLER LOST TO THE DESERT')
    expect(sinkFlashText('Spice Harvester')).toBe('SPICE HARVESTER LOST TO THE DESERT')
  })
})

describe('when the sink flash shows', () => {
  it('shows once per sunk ship, on the board that was hit, as the sink explosion plays', () => {
    const sinking: GameEvent = {
      type: 'shot',
      by: 'player',
      coord: { r: 0, c: 4 },
      result: 'sunk',
      ship: crawler,
    }
    expect(flashesWhilePlaying([sinking])).toEqual({
      ai: ['SANDCRAWLER LOST TO THE DESERT'],
      player: [],
    })
    let q = enqueueEvents(createShotQueue(), [sinking]).state
    expect(isSinkMoment(q.active)).toBe(false)
    q = advanceQueue(q).state
    expect(q.active).toMatchObject({ phase: 'impact' })
    expect(isSinkMoment(q.active)).toBe(true)
    q = advanceQueue(q).state
    expect(q.active).toMatchObject({ phase: 'sinking' })
    expect(isSinkMoment(q.active)).toBe(false)
  })

  it('never shows for a plain hit, a miss or a rock', () => {
    const events: GameEvent[] = (['hit', 'miss', 'rock'] as const).map((result, i) => ({
      type: 'shot',
      by: i % 2 ? 'ai' : 'player',
      coord: { r: i, c: 0 },
      result,
      ...(result === 'hit' ? { ship: crawler } : {}),
    }))
    expect(flashesWhilePlaying(events)).toEqual({ ai: [], player: [] })
  })

  it('a worm strike that sinks two ships flashes both, in order, on the struck board', () => {
    const strike: GameEvent = {
      type: 'worm-strike',
      by: 'ai',
      target: 'player',
      line: [{ r: 2, c: 0 }],
      hits: [],
      sunk: [
        { side: 'player', ship: harvA },
        { side: 'player', ship: crawler },
      ],
    }
    expect(flashesWhilePlaying([strike])).toEqual({
      ai: [],
      player: ['SPICE HARVESTER LOST TO THE DESERT', 'SANDCRAWLER LOST TO THE DESERT'],
    })
    const quiet: GameEvent = { ...strike, sunk: [] }
    expect(flashesWhilePlaying([quiet])).toEqual({ ai: [], player: [] })
  })

  it('a special attack flashes each ship it sinks on the board that ship was on', () => {
    const power: GameEvent = {
      type: 'power',
      by: 'player',
      power: 'thumper',
      target: { coord: { r: 2, c: 1 } },
      area: [{ r: 2, c: 1 }],
      shots: [{ coord: { r: 2, c: 1 }, result: 'sunk', ship: harvA }],
      friendly: [{ coord: { r: 4, c: 0 }, ship: harvB }],
      sunk: [
        { side: 'ai', ship: harvA },
        { side: 'player', ship: harvB },
      ],
      landed: true,
    }
    expect(flashesWhilePlaying([power])).toEqual({
      ai: ['SPICE HARVESTER LOST TO THE DESERT'],
      player: ['SPICE HARVESTER LOST TO THE DESERT'],
    })
  })
})

describe('sink flash queue', () => {
  const flash = (key: string, text = key) => ({
    key,
    side: 'ai' as const,
    text,
    announcement: `Enemy ${text} lost to the desert.`,
  })

  it('shows the first flash at once and queues the rest one after the other, with a gap', () => {
    let q: SinkFlashQueue = enqueueSinkFlashes(createSinkFlashQueue(), [flash('a'), flash('b')])
    expect(q.shown?.key).toBe('a')
    expect(q.pending.map((f) => f.key)).toEqual(['b'])
    q = enqueueSinkFlashes(q, [flash('c')])
    expect(q.shown?.key).toBe('a')
    const order: (string | null)[] = []
    while (q.shown || q.resting) {
      order.push(q.shown?.key ?? null)
      q = q.shown ? finishSinkFlash(q) : showNextSinkFlash(q)
    }
    expect(order).toEqual(['a', null, 'b', null, 'c'])
    expect(q).toEqual(createSinkFlashQueue())
  })

  it('never queues the same ship twice', () => {
    let q = enqueueSinkFlashes(createSinkFlashQueue(), [flash('a'), flash('a')])
    expect(q.pending).toEqual([])
    q = enqueueSinkFlashes(q, [flash('a')])
    expect(q.pending).toEqual([])
    q = enqueueSinkFlashes(q, [flash('b'), flash('b')])
    expect(q.pending.map((f) => f.key)).toEqual(['b'])
  })

  it('a flash arriving during the gap waits for it', () => {
    let q = enqueueSinkFlashes(createSinkFlashQueue(), [flash('a'), flash('b')])
    q = finishSinkFlash(q)
    q = enqueueSinkFlashes(q, [flash('c')])
    expect(q.shown).toBeNull()
    expect(showNextSinkFlash(q).shown?.key).toBe('b')
  })
})
