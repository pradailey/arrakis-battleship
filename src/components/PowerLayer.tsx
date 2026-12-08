import type { CSSProperties, RefObject } from 'react'
import { useLayoutEffect, useState } from 'react'
import type { Coord } from '../game'
import { BOARD_SIZE } from '../game'
import { POWERS } from '../game/powers'
import type { ShotQueueItem } from '../game/shotQueue'
import { durationForItem } from '../game/shotQueue'
import './PowerLayer.css'
import { WormBody } from './WormLayer'

type PowerItem = Extract<ShotQueueItem, { kind: 'power' }>

type Box = { x: number; y: number; w: number; h: number }

type Geometry = {
  readonly id: number
  /** The struck area on the target board, in px inside the boards container. */
  readonly area: Box
  /** The thumper's centre cell (or the lasgun's aim cell). */
  readonly center: Box
  /** Each new cell fired, for the impact flashes. */
  readonly cells: readonly Box[]
  /** The same area on the attacker's own board, if the thumper's worm reaches it. */
  readonly own: Box | null
  readonly cell: number
}

type Props = {
  active: ShotQueueItem | null
  reducedMotion: boolean
  containerRef: RefObject<HTMLDivElement | null>
  enemyBoardRef: RefObject<HTMLElement | null>
  ownBoardRef: RefObject<HTMLElement | null>
}

function cellBox(board: HTMLElement, box: DOMRect, { r, c }: Coord): Box | null {
  const el = board.querySelectorAll('[role="grid"] button')[r * BOARD_SIZE + c]
  if (!el) return null
  const rect = el.getBoundingClientRect()
  return { x: rect.left - box.left, y: rect.top - box.top, w: rect.width, h: rect.height }
}

function areaBox(board: HTMLElement, box: DOMRect, cells: readonly Coord[]): Box | null {
  const boxes = cells.map((c) => cellBox(board, box, c)).filter((b): b is Box => b !== null)
  if (boxes.length === 0) return null
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  const right = Math.max(...boxes.map((b) => b.x + b.w))
  const bottom = Math.max(...boxes.map((b) => b.y + b.h))
  return { x, y, w: right - x, h: bottom - y }
}

function measure(
  item: PowerItem,
  container: HTMLElement | null,
  enemyBoard: HTMLElement | null,
  ownBoard: HTMLElement | null,
): Geometry | null {
  const target = item.target === 'ai' ? enemyBoard : ownBoard
  const own = item.target === 'ai' ? ownBoard : enemyBoard
  if (!container || !target || !own) return null
  const box = container.getBoundingClientRect()
  const area = areaBox(target, box, item.area)
  const center = cellBox(target, box, item.center)
  if (!area || !center) return null
  return {
    id: item.id,
    area,
    center,
    cells: item.shots.map((c) => cellBox(target, box, c)).filter((b): b is Box => b !== null),
    own: item.power === 'thumper' ? areaBox(own, box, item.area) : null,
    cell: center.w,
  }
}

const boxVars = (prefix: string, b: Box) => ({
  [`--${prefix}-x`]: `${b.x}px`,
  [`--${prefix}-y`]: `${b.y}px`,
  [`--${prefix}-w`]: `${b.w}px`,
  [`--${prefix}-h`]: `${b.h}px`,
})

/** A warship silhouette for the lasgun: an original, angular hull with an underslung emitter. */
function Warship() {
  return (
    <svg className="power-ship__svg" viewBox="0 0 120 40" aria-hidden="true">
      <path className="power-ship__hull" d="M4 18L30 8h60l26 10-26 10H30z" />
      <path className="power-ship__deck" d="M38 12h44l8 6-8 6H38l-8-6z" />
      <path className="power-ship__emitter" d="M54 27h12l-2 8h-8z" />
    </svg>
  )
}

/** The thumper: a stake with a striking head, driven into the sand. */
function Thumper() {
  return (
    <svg className="power-thumper__svg" viewBox="0 0 24 48" aria-hidden="true">
      <rect className="power-thumper__stake" x="10" y="10" width="4" height="34" rx="1" />
      <rect className="power-thumper__head" x="5" y="4" width="14" height="8" rx="2" />
      <path className="power-thumper__tip" d="M10 44h4l-2 4z" />
    </svg>
  )
}

/**
 * Plays a special attack from the event queue: the cinematic beat (vignette, slow zoom on the area
 * and the banner), the thumper's pulses or the warship's charge, the worm or the beam, and a flash
 * on each impacted cell. Reduced motion keeps the banner and the flashes but drops the zoom, the
 * shake and the sweep.
 */
export function PowerLayer({
  active,
  reducedMotion,
  containerRef,
  enemyBoardRef,
  ownBoardRef,
}: Props) {
  const item = active?.kind === 'power' ? active : null
  const itemId = item?.id ?? null
  const [geometry, setGeometry] = useState<Geometry | null>(null)

  useLayoutEffect(() => {
    if (!item) return
    setGeometry(measure(item, containerRef.current, enemyBoardRef.current, ownBoardRef.current))
    // Measure once per attack; its phases reuse the same geometry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, containerRef, enemyBoardRef, ownBoardRef])

  if (!item || !geometry || geometry.id !== item.id) return null

  const { area, center } = geometry
  const horizontal = item.area.every((c) => c.r === item.area[0]?.r)
  const vars = {
    '--power-ms': `${durationForItem(item, reducedMotion)}ms`,
    '--power-cell': `${geometry.cell}px`,
    ...boxVars('power-area', area),
    ...boxVars('power-center', center),
  } as CSSProperties
  const { phase } = item
  const thumper = item.power === 'thumper'

  return (
    <div
      className={`power-layer power-layer--${item.power} power-layer--${reducedMotion ? 'reduced' : 'full'}`}
      data-testid="power-layer"
      data-power={item.power}
      data-phase={phase}
      data-by={item.by}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-hidden="true"
      style={vars}
    >
      {phase === 'cinematic' && (
        <>
          <div key={`vignette-${item.id}`} className="power-vignette" />
          <div key={`banner-${item.id}`} className="power-banner" data-testid="power-banner">
            {POWERS[item.power].banner}
          </div>
        </>
      )}
      <div className={`power-area power-area--${phase}`} />
      {thumper && (phase === 'charge' || phase === 'strike') && (
        <div key={`thumper-${item.id}`} className={`power-thumper power-thumper--${phase}`}>
          <Thumper />
        </div>
      )}
      {thumper &&
        phase === 'charge' &&
        (reducedMotion ? [0] : [0, 1, 2, 3]).map((i) => (
          <span
            key={`pulse-${item.id}-${i}`}
            className="power-pulse"
            style={{ animationDelay: `calc(var(--power-ms) * ${i * 0.22})` }}
          />
        ))}
      {thumper && phase === 'strike' && (
        <>
          <span key={`heave-${item.id}`} className="power-heave" />
          {!reducedMotion && (
            <div key={`worm-${item.id}`} className="power-worm" data-testid="power-worm">
              <WormBody />
            </div>
          )}
          {!reducedMotion &&
            Array.from({ length: 10 }, (_, i) => (
              <span
                key={`debris-${item.id}-${i}`}
                className="power-debris"
                style={{ '--debris-angle': `${i * 36}deg` } as CSSProperties}
              />
            ))}
        </>
      )}
      {!thumper && (phase === 'charge' || phase === 'strike') && (
        <div
          key={`ship-${item.id}`}
          className={`power-ship power-ship--${phase}${horizontal ? '' : ' power-ship--vertical'}`}
        >
          <Warship />
        </div>
      )}
      {!thumper && phase === 'charge' && <span key={`glow-${item.id}`} className="power-glow" />}
      {!thumper && phase === 'strike' && (
        <span
          key={`beam-${item.id}`}
          className={`power-beam power-beam--${horizontal ? 'h' : 'v'}`}
          data-testid="power-beam"
        />
      )}
      {phase === 'impact' &&
        geometry.cells.map((b, i) => (
          <span
            key={`flash-${item.id}-${i}`}
            className="power-flash"
            style={boxVars('flash', b) as CSSProperties}
          />
        ))}
      {phase === 'impact' && geometry.own && (
        <span
          key={`own-${item.id}`}
          className="power-own"
          style={boxVars('own', geometry.own) as CSSProperties}
        />
      )}
    </div>
  )
}
