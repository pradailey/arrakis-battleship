import { describe, expect, it } from 'vitest'
import { composite, contrastRatio, hueSaturation, parseColor, relativeLuminance } from './contrast'

describe('colour contrast helpers', () => {
  it('parses hex and rgb() colours, with and without alpha', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 })
    expect(parseColor('#1C0404')).toEqual({ r: 28, g: 4, b: 4, a: 1 })
    expect(parseColor('rgb(24 6 4 / 82%)')).toEqual({ r: 24, g: 6, b: 4, a: 0.82 })
    expect(parseColor('rgba(10, 20, 30, 0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 })
    expect(() => parseColor('red')).toThrow(/Unsupported/)
  })

  it('matches the WCAG reference values', () => {
    expect(relativeLuminance('#000')).toBe(0)
    expect(relativeLuminance('#fff')).toBeCloseTo(1, 6)
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 6)
    expect(contrastRatio('#777', '#fff')).toBeCloseTo(4.48, 2)
    expect(contrastRatio('#fff', '#777')).toBe(contrastRatio('#777', '#fff'))
  })

  it('composites a translucent colour over an opaque one', () => {
    expect(composite('rgb(0 0 0 / 50%)', '#ffffff')).toEqual({ r: 128, g: 128, b: 128, a: 1 })
    expect(composite('#123456', '#ffffff')).toEqual(parseColor('#123456'))
    expect(composite('rgb(0 0 0 / 0%)', '#abcdef')).toEqual(parseColor('#abcdef'))
  })

  it('reports hue and saturation', () => {
    expect(hueSaturation('#ff0000')).toEqual({ hue: 0, saturation: 1 })
    expect(hueSaturation('#00ff00').hue).toBeCloseTo(120)
    expect(hueSaturation('#808080').saturation).toBe(0)
  })
})
