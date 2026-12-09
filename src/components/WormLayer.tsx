import type { CSSProperties, RefObject } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BOARD_SIZE, wormLineName } from '../game'
import type { ShotQueueItem } from '../game/shotQueue'
import { wormAnimationMs } from '../game/shotQueue'
import './WormLayer.css'

type WormItem = Extract<ShotQueueItem, { kind: 'worm-warning' | 'worm-strike' }>

/** Where the worm line sits inside the boards container, in px. */
type Geometry = {
  readonly id: number
  /** Centre of the first and last cell of the line. */
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
  readonly cell: number
  /** Point on the grid edge the ripples start from. */
  readonly fromX: number
  readonly fromY: number
  /** Centre of the target grid, for the worm-sign banner. */
  readonly gridX: number
  readonly gridY: number
  readonly gridW: number
}

type Props = {
  active: ShotQueueItem | null
  reducedMotion: boolean
  containerRef: RefObject<HTMLDivElement | null>
  enemyBoardRef: RefObject<HTMLElement | null>
  ownBoardRef: RefObject<HTMLElement | null>
}

function measure(
  item: WormItem,
  container: HTMLElement | null,
  enemyBoard: HTMLElement | null,
  ownBoard: HTMLElement | null,
): Geometry | null {
  const board = item.target === 'ai' ? enemyBoard : ownBoard
  const first = item.line[0]
  const last = item.line[item.line.length - 1]
  if (!container || !board || !first || !last) return null
  const grid = board.querySelector('[role="grid"]')
  const cells = board.querySelectorAll('[role="grid"] button')
  const a = cells[first.r * BOARD_SIZE + first.c]
  const b = cells[last.r * BOARD_SIZE + last.c]
  if (!grid || !a || !b) return null
  const box = container.getBoundingClientRect()
  const g = grid.getBoundingClientRect()
  const ra = a.getBoundingClientRect()
  const rb = b.getBoundingClientRect()
  const x0 = ra.left - box.left + ra.width / 2
  const y0 = ra.top - box.top + ra.height / 2
  const x1 = rb.left - box.left + rb.width / 2
  const y1 = rb.top - box.top + rb.height / 2
  const gridX = g.left - box.left + g.width / 2
  const gridY = g.top - box.top + g.height / 2
  const midX = (x0 + x1) / 2
  const midY = (y0 + y1) / 2
  // The ripples run in from the grid edge farther from the line, along the line's own axis.
  const horizontal = first.r === last.r
  const fromX = horizontal ? (midX > gridX ? g.left - box.left : g.right - box.left) : midX
  const fromY = horizontal ? midY : midY > gridY ? g.top - box.top : g.bottom - box.top
  return {
    id: item.id,
    x0,
    y0,
    x1,
    y1,
    cell: ra.width,
    fromX,
    fromY,
    gridX,
    gridY,
    gridW: g.width,
  }
}

/** An original drawing: a ridged, tapering body ending in a round maw ringed with teeth. */
export function WormBody() {
  const teeth = Array.from({ length: 12 }, (_, i) => (i * 360) / 12)
  return (
    <svg className="worm__svg" viewBox="0 0 160 48" aria-hidden="true">
      <path className="worm__hide" d="M2 24C20 15 50 9 84 8l52 2v28l-52 2C50 39 20 33 2 24z" />
      {[28, 46, 64, 82, 100, 118].map((x) => (
        <path key={x} className="worm__ridge" d={`M${x} ${11 + x / 40}q-5 13 0 ${26 - x / 20}`} />
      ))}
      <circle className="worm__lip" cx="138" cy="24" r="20" />
      <circle className="worm__maw" cx="138" cy="24" r="13" />
      {teeth.map((deg) => (
        <path
          key={deg}
          className="worm__tooth"
          d="M138 11.5l2 5h-4z"
          transform={`rotate(${deg} 138 24)`}
        />
      ))}
    </svg>
  )
}

/**
 * Plays the sandworm on the board the queue's worm item targets: the worm-sign banner, then the
 * ripples of the approach, the worm surfacing and sweeping the line, and its dive back under.
 * Under reduced motion it is a flash and a single ripple.
 */
export function WormLayer({
  active,
  reducedMotion,
  containerRef,
  enemyBoardRef,
  ownBoardRef,
}: Props) {
  const item = active?.kind === 'worm-warning' || active?.kind === 'worm-strike' ? active : null
  const [geometry, setGeometry] = useState<Geometry | null>(null)
  const itemId = item?.id ?? null

  useLayoutEffect(() => {
    if (!item) return
    setGeometry(measure(item, containerRef.current, enemyBoardRef.current, ownBoardRef.current))
    // Measure once per worm item; its phases reuse the same geometry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, containerRef, enemyBoardRef, ownBoardRef])

  // On a phone the boards are stacked, so the worm's board may be off screen: bring the line into
  // view while the worm plays, then put the page back where the player left it.
  const savedScroll = useRef<number | null>(null)
  const target = item?.target ?? null
  useEffect(() => {
    const behavior: ScrollBehavior = reducedMotion ? 'auto' : 'smooth'
    if (itemId === null) {
      if (savedScroll.current !== null) window.scrollTo({ top: savedScroll.current, behavior })
      savedScroll.current = null
      return
    }
    const board = target === 'ai' ? enemyBoardRef.current : ownBoardRef.current
    const grid = board?.querySelector('[role="grid"]')
    if (!grid || typeof window.scrollTo !== 'function') return
    const rect = grid.getBoundingClientRect()
    if (rect.top >= 0 && rect.bottom <= window.innerHeight) return
    savedScroll.current ??= window.scrollY
    grid.scrollIntoView({ block: 'center', behavior })
  }, [itemId, target, reducedMotion, enemyBoardRef, ownBoardRef])

  if (!item || !geometry || geometry.id !== item.id) return null

  const { x0, y0, x1, y1, cell } = geometry
  const travel = Math.hypot(x1 - x0, y1 - y0)
  const midX = (x0 + x1) / 2
  const midY = (y0 + y1) / 2
  const vars = {
    '--worm-ms': `${wormAnimationMs(item, reducedMotion)}ms`,
    '--worm-x': `${x0}px`,
    '--worm-y': `${y0}px`,
    '--worm-mid-x': `${midX}px`,
    '--worm-mid-y': `${midY}px`,
    '--worm-from-x': `${geometry.fromX}px`,
    '--worm-from-y': `${geometry.fromY}px`,
    '--worm-dx': `${midX - geometry.fromX}px`,
    '--worm-dy': `${midY - geometry.fromY}px`,
    '--worm-travel': `${travel}px`,
    '--worm-angle': `${(Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI}deg`,
    '--worm-cell': `${cell}px`,
    '--worm-span': `${travel + cell}px`,
    '--worm-grid-x': `${geometry.gridX}px`,
    '--worm-grid-y': `${geometry.gridY}px`,
    '--worm-grid-w': `${geometry.gridW}px`,
  } as CSSProperties
  const phase = item.kind === 'worm-warning' ? 'sign' : item.phase
  // Empty sand the worm has swept so far: each gets a sand puff as its miss marker appears.
  const puffs =
    item.kind === 'worm-strike' && phase !== 'approach' && !reducedMotion
      ? item.line.flatMap((cell, i) => {
          if (i >= item.swept || !item.marks.some((m) => m.r === cell.r && m.c === cell.c))
            return []
          const t = item.line.length > 1 ? i / (item.line.length - 1) : 0
          return [{ i, x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t }]
        })
      : []
  const motion = reducedMotion ? 'reduced' : 'full'

  return (
    <div
      className={`worm-layer worm-layer--${motion}`}
      data-testid="worm-layer"
      data-phase={phase}
      data-target={item.target}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-swept={item.kind === 'worm-strike' ? item.swept : undefined}
      aria-hidden="true"
      style={vars}
    >
      {phase === 'sign' && (
        <div key={`sign-${item.id}`} className="worm-sign" data-testid="worm-sign">
          <strong>Worm sign</strong>
          <span>near {wormLineName(item.line)}</span>
          <small className="worm-sign__note">Sandworm strikes next move</small>
        </div>
      )}
      {phase === 'approach' &&
        (reducedMotion ? (
          <span key={`ring-${item.id}`} className="worm-ring" />
        ) : (
          [0, 1, 2].map((i) => (
            <span
              key={`ripple-${item.id}-${i}`}
              className="worm-ripple"
              style={{ animationDelay: `calc(var(--worm-ms) * ${i * 0.18})` }}
            />
          ))
        ))}
      {(phase === 'surface' || phase === 'submerge') && (
        <span key={`sand-${item.id}-${phase}`} className={`worm-sand worm-sand--${phase}`} />
      )}
      {puffs.map(({ i, x, y }) => (
        <span
          key={`puff-${item.id}-${i}`}
          className="worm-puff"
          data-testid="worm-puff"
          style={{ left: `${x}px`, top: `${y}px` }}
        />
      ))}
      {!reducedMotion && (phase === 'surface' || phase === 'submerge') && (
        <div key={`worm-${item.id}-${phase}`} className={`worm worm--${phase}`} data-testid="worm">
          <WormBody />
        </div>
      )}
    </div>
  )
}
