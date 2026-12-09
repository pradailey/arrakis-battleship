/** Rectangle in viewport pixels, as returned by getBoundingClientRect. */
export type Rect = { left: number; top: number; right: number; bottom: number }

/** Sizes a distant figure may shrink to before it is hidden. */
export const FIT_SCALES = [1, 0.8, 0.64, 0.5] as const

/** Free space kept between a figure and any control. */
export const FIT_GAP = 8

/** The figure's box at `scale`, shrunk toward its bottom corner on the `anchor` side. */
export function scaledRect(base: Rect, scale: number, anchor: 'left' | 'right'): Rect {
  const width = (base.right - base.left) * scale
  const height = (base.bottom - base.top) * scale
  const top = base.bottom - height
  return anchor === 'left'
    ? { left: base.left, right: base.left + width, top, bottom: base.bottom }
    : { left: base.right - width, right: base.right, top, bottom: base.bottom }
}

export function overlaps(a: Rect, b: Rect, gap = 0): boolean {
  return (
    a.left < b.right + gap &&
    b.left < a.right + gap &&
    a.top < b.bottom + gap &&
    b.top < a.bottom + gap
  )
}

/**
 * Largest scale from FIT_SCALES at which the figure stays inside the viewport and clear of every
 * control, or 0 when even the smallest size would touch one (the figure is then hidden).
 */
export function fitFigure(
  base: Rect,
  anchor: 'left' | 'right',
  controls: readonly Rect[],
  viewport: { width: number; height: number },
  gap = FIT_GAP,
): number {
  for (const scale of FIT_SCALES) {
    const rect = scaledRect(base, scale, anchor)
    const inside =
      rect.left >= 0 &&
      rect.right <= viewport.width &&
      rect.top >= 0 &&
      rect.bottom <= viewport.height
    if (inside && !controls.some((c) => overlaps(rect, c, gap))) return scale
  }
  return 0
}
