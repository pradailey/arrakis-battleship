import { useEffect, useRef } from 'react'

type Grain = { x: number; y: number; vx: number; vy: number; size: number; alpha: number }

/** Twilight desert with drifting sand. One small canvas, capped DPR and grain count. */
export function SandBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let width = 0
    let height = 0
    let grains: Grain[] = []
    let frame = 0
    let last = performance.now()

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.min(160, Math.floor((width * height) / 9000))
      grains = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: height * (0.35 + Math.random() * 0.65),
        vx: 18 + Math.random() * 40,
        vy: -4 + Math.random() * 8,
        size: 0.6 + Math.random() * 1.6,
        alpha: 0.15 + Math.random() * 0.45,
      }))
    }

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      ctx.clearRect(0, 0, width, height)
      for (const g of grains) {
        g.x += g.vx * dt
        g.y += g.vy * dt + Math.sin((now / 900 + g.x / 80) * 1.3) * 0.15
        if (g.x > width + 4) {
          g.x = -4
          g.y = height * (0.35 + Math.random() * 0.65)
        }
        ctx.globalAlpha = g.alpha
        ctx.fillStyle = '#f3c58a'
        ctx.fillRect(g.x, g.y, g.size, g.size)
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

    resize()
    draw(performance.now())
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <div className="desert" aria-hidden="true">
      <div className="desert__sky" />
      <div className="desert__moon" />
      <div className="desert__dune desert__dune--far" />
      <div className="desert__dune desert__dune--mid" />
      <div className="desert__dune desert__dune--near" />
      <canvas ref={canvasRef} className="desert__sand" />
    </div>
  )
}
