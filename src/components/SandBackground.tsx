import { useEffect, useRef } from 'react'
import { DesertLand, DesertStars, DistantOrnithopter, DistantTroops } from './DesertArt'
import './DesertScene.css'
import type { Rect } from './sceneFit'
import { FIT_SCALES, fitFigure } from './sceneFit'

type Grain = { x: number; y: number; vx: number; vy: number; size: number; alpha: number }

/** Where the horizon falls inside .desert__land: 120 of the 500-unit view box. */
const HORIZON = 120 / 500

/** Anything the distant figures must not sit behind. */
const CONTROLS = [
  'button',
  'input',
  'select',
  'summary',
  'a[href]',
  'label',
  'h1',
  'h2',
  'h3',
  'p',
  'li',
  'nav',
  'section',
  '[role="dialog"]',
  '[role="toolbar"]',
  '.panel',
  '.grid-wrap',
  '.game__turn',
].join(',')

const isShown = (el: Element) =>
  typeof el.checkVisibility === 'function'
    ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    : true

/** Rendered once behind the whole app: twilight sky, layered dunes, distant figures, drifting sand. */
/** Mulberry32 seeded from the clock, kept apart from Math.random. */
function sceneRandom(): () => number {
  let a = (Date.now() ^ (performance.now() * 1000)) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function SandBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const landRef = useRef<HTMLDivElement>(null)
  const thopterRef = useRef<HTMLDivElement>(null)
  const troopsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const land = landRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !land || !ctx) return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let width = 0
    let height = 0
    let horizon = 0
    let grains: Grain[] = []
    let frame = 0
    let last = performance.now()
    // A private generator: drawing from Math.random every frame would shift any seeded sequence
    // the rest of the page (or a test) relies on by an amount that depends on frame rate.
    const random = sceneRandom()
    const spawnY = () => horizon + (height - horizon) * random() ** 0.8

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      width = canvas.clientWidth
      height = canvas.clientHeight
      const box = land.getBoundingClientRect()
      horizon = Math.max(0, box.top + box.height * HORIZON)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.min(140, Math.floor((width * (height - horizon)) / 3500))
      grains = Array.from({ length: count }, () => ({
        x: random() * width,
        y: spawnY(),
        vx: 22 + random() * 46,
        vy: -6 + random() * 6,
        size: 0.6 + random() * 1.4,
        alpha: 0.15 + random() * 0.4,
      }))
    }

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = '#f6cf98'
      for (const g of grains) {
        g.x += g.vx * dt
        g.y += g.vy * dt + Math.sin(now / 700 + g.x / 60) * 0.12
        if (g.x > width + 6 || g.y < horizon - 10) {
          g.x = -6
          g.y = spawnY()
        }
        ctx.globalAlpha = g.alpha
        ctx.fillRect(g.x, g.y, g.size * 2.4, g.size * 0.7)
      }
      ctx.globalAlpha = 1
      if (!reduceMotion) frame = requestAnimationFrame(draw)
    }

    const onVisibility = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden && !reduceMotion) {
        last = performance.now()
        frame = requestAnimationFrame(draw)
      }
    }

    const onResize = () => {
      resize()
      if (reduceMotion) draw(performance.now())
    }

    resize()
    draw(performance.now())
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // Shrinks or hides the distant figures so they never sit behind a board, menu or control.
  useEffect(() => {
    const spots = [
      [thopterRef.current, 'left'],
      [troopsRef.current, 'right'],
    ] as const
    let frame = 0
    const update = () => {
      frame = 0
      const viewport = {
        width: document.documentElement.clientWidth,
        height: window.innerHeight,
      }
      const bases = spots.map(([el]) => el?.getBoundingClientRect())
      const controls: Rect[] = []
      for (const el of document.querySelectorAll(CONTROLS)) {
        if (el.closest('.desert')) continue
        const r = el.getBoundingClientRect()
        if (r.width * r.height < 4) continue
        const near = bases.some(
          (b) => b && r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom,
        )
        // Only boxes near a figure matter, so visibility is checked for those alone.
        if (near && !isShown(el)) continue
        controls.push(r)
      }
      spots.forEach(([el, anchor], i) => {
        const base = bases[i]
        if (!el || !base) return
        const scale = fitFigure(base, anchor, controls, viewport)
        el.style.setProperty('--fit', String(scale || FIT_SCALES.at(-1)))
        el.dataset.fit = scale ? 'shown' : 'hidden'
      })
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const root = document.getElementById('root') ?? document.body
    const mutations = new MutationObserver(schedule)
    mutations.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['hidden', 'open', 'aria-expanded', 'data-log'],
    })
    const sizes = new ResizeObserver(schedule)
    sizes.observe(root)
    // A panel that fades in is skipped while transparent, so check again once it has settled.
    const settled = (e: Event) => {
      if (!(e.target instanceof Element) || !e.target.closest('.desert')) schedule()
    }
    window.addEventListener('animationend', settled, true)
    window.addEventListener('transitionend', settled, true)
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, { passive: true, capture: true })
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      mutations.disconnect()
      sizes.disconnect()
      window.removeEventListener('animationend', settled, true)
      window.removeEventListener('transitionend', settled, true)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, { capture: true })
    }
  }, [])

  return (
    <div className="desert" aria-hidden="true">
      <div className="desert__scene">
        <div className="desert__sky" />
        <DesertStars />
        <div className="desert__glow" />
        <div ref={landRef} className="desert__land-box">
          <DesertLand />
        </div>
        <div className="desert__texture" />
        <div className="desert__shimmer" />
        <div ref={thopterRef} className="desert__spot desert__spot--left" data-fit="hidden">
          <DistantOrnithopter />
        </div>
        <div className="desert__dust" />
        <div ref={troopsRef} className="desert__spot desert__spot--right" data-fit="hidden">
          <DistantTroops />
        </div>
        <canvas ref={canvasRef} className="desert__sand" />
        <div className="desert__grain" />
      </div>
    </div>
  )
}
