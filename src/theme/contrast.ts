/** Colour maths for the theme's contrast checks (WCAG 2 relative luminance and contrast ratio). */

export type Rgba = Readonly<{ r: number; g: number; b: number; a: number }>

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const RGB = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[/,]\s*([\d.]+)(%?))?\s*\)$/i

/** Parses `#rgb`, `#rrggbb`, `rgb(r g b / a%)` and `rgba(r, g, b, a)`. Throws on anything else. */
export function parseColor(css: string): Rgba {
  const value = css.trim()
  const hex = HEX.exec(value)
  if (hex) {
    const digits = hex[1]!
    const full = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
      a: 1,
    }
  }
  const rgb = RGB.exec(value)
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]) / (rgb[5] === '%' ? 100 : 1)
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a: alpha }
  }
  throw new Error(`Unsupported colour: ${css}`)
}

const channel = (v: number) => {
  const s = v / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

/** WCAG relative luminance of an opaque colour, 0 (black) to 1 (white). */
export function relativeLuminance(color: string | Rgba): number {
  const { r, g, b } = typeof color === 'string' ? parseColor(color) : color
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** WCAG contrast ratio between two opaque colours, 1 to 21. */
export function contrastRatio(a: string | Rgba, b: string | Rgba): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** Paints a (possibly translucent) colour over an opaque one and returns the opaque result. */
export function composite(over: string | Rgba, under: string | Rgba): Rgba {
  const top = typeof over === 'string' ? parseColor(over) : over
  const base = typeof under === 'string' ? parseColor(under) : under
  const mix = (t: number, u: number) => Math.round(t * top.a + u * (1 - top.a))
  return { r: mix(top.r, base.r), g: mix(top.g, base.g), b: mix(top.b, base.b), a: 1 }
}

/** HSL hue (degrees) and saturation (0 to 1), used to check that hits read as red and misses as neutral. */
export function hueSaturation(color: string | Rgba): { hue: number; saturation: number } {
  const { r, g, b } = typeof color === 'string' ? parseColor(color) : color
  const [rn, gn, bn] = [r / 255, g / 255, b / 255]
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  const l = (max + min) / 2
  if (d === 0) return { hue: 0, saturation: 0 }
  const saturation = d / (1 - Math.abs(2 * l - 1))
  const sector =
    max === rn ? ((gn - bn) / d + 6) % 6 : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4
  return { hue: sector * 60, saturation }
}
