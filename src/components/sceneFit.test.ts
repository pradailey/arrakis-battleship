import { describe, expect, it } from 'vitest'
import { FIT_SCALES, fitFigure, overlaps, scaledRect } from './sceneFit'

const viewport = { width: 1280, height: 800 }
const thopter = { left: 10, top: 400, right: 170, bottom: 470 }
const troops = { left: 1150, top: 410, right: 1270, bottom: 470 }

describe('scaledRect', () => {
  it('shrinks toward the bottom corner on the anchor side', () => {
    expect(scaledRect(thopter, 0.5, 'left')).toEqual({ left: 10, right: 90, top: 435, bottom: 470 })
    expect(scaledRect(troops, 0.5, 'right')).toEqual({
      left: 1210,
      right: 1270,
      top: 440,
      bottom: 470,
    })
  })
})

describe('overlaps', () => {
  const a = { left: 0, top: 0, right: 10, bottom: 10 }
  it('detects touching boxes only within the gap', () => {
    expect(overlaps(a, { left: 12, top: 0, right: 20, bottom: 10 })).toBe(false)
    expect(overlaps(a, { left: 12, top: 0, right: 20, bottom: 10 }, 4)).toBe(true)
    expect(overlaps(a, { left: 5, top: 5, right: 20, bottom: 20 })).toBe(true)
  })
})

describe('fitFigure', () => {
  it('keeps full size when the edge is free', () => {
    expect(fitFigure(thopter, 'left', [], viewport)).toBe(1)
  })

  it('shrinks the figure to clear a board that starts close to the edge', () => {
    const board = { left: 120, top: 100, right: 600, bottom: 700 }
    const scale = fitFigure(thopter, 'left', [board], viewport)
    expect(scale).toBeGreaterThan(0)
    expect(scale).toBeLessThan(1)
    expect(overlaps(scaledRect(thopter, scale, 'left'), board, 8)).toBe(false)
  })

  it('hides the figure when even the smallest size would sit behind a control', () => {
    const menu = { left: 20, top: 300, right: 370, bottom: 560 }
    expect(fitFigure(thopter, 'left', [menu], viewport)).toBe(0)
    const panel = { left: 1100, top: 0, right: 1280, bottom: 800 }
    expect(fitFigure(troops, 'right', [panel], viewport)).toBe(0)
  })

  it('ignores controls above or below the figure', () => {
    const header = { left: 0, top: 0, right: 1280, bottom: 60 }
    const footer = { left: 0, top: 600, right: 1280, bottom: 800 }
    expect(fitFigure(troops, 'right', [header, footer], viewport)).toBe(1)
  })

  it('hides a figure that would spill out of the viewport', () => {
    expect(fitFigure({ ...thopter, left: -5 }, 'left', [], viewport)).toBe(0)
    expect(FIT_SCALES.at(-1)).toBeGreaterThan(0)
  })
})
