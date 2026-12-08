import type { CSSProperties, PointerEvent, ReactNode, Ref } from 'react'
import { shipTypeOf } from '../assets/ships'
import type { Coord, PlacedShip } from '../game'
import { BOARD_SIZE } from '../game'
import { useGridNavigation } from '../hooks/useGridNavigation'
import type { Faction } from './ShipArt'
import { RockLayer } from './RockLayer'
import { ShipArt } from './ShipArt'
import './SunkReveal.css'

export type CellInfo = {
  className?: string
  label: string
  content?: ReactNode
  disabled?: boolean
  /** A boulder cell. Its art is drawn by the rock layer, merged with touching rocks. */
  rock?: boolean
}

type Props = {
  label: string
  cell: (coord: Coord) => CellInfo
  onCellClick?: (coord: Coord) => void
  onCellHover?: (coord: Coord | null) => void
  onCellPointerDown?: (coord: Coord, event: PointerEvent<HTMLButtonElement>) => void
  gridRef?: Ref<HTMLDivElement>
  shipLayer?: ReactNode
  disabled?: boolean
  className?: string
}

const COLS = Array.from({ length: BOARD_SIZE }, (_, i) => String.fromCharCode(65 + i))
const ROWS = Array.from({ length: BOARD_SIZE }, (_, i) => i)

export function Grid({
  label,
  cell,
  onCellClick,
  onCellHover,
  onCellPointerDown,
  gridRef,
  shipLayer,
  disabled,
  className = '',
}: Props) {
  const nav = useGridNavigation(onCellHover)
  const infos = ROWS.map((r) => COLS.map((_, c) => cell({ r, c })))
  const rocks = infos.flatMap((row, r) => row.flatMap((info, c) => (info.rock ? [{ r, c }] : [])))
  return (
    <div className={`grid-wrap ${className}`}>
      <div className="grid-cols" aria-hidden="true">
        {COLS.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      <div className="grid-rows" aria-hidden="true">
        {ROWS.map((r) => (
          <span key={r}>{r + 1}</span>
        ))}
      </div>
      <div
        ref={gridRef}
        className={`grid${disabled ? ' grid--disabled' : ''}`}
        role="grid"
        aria-label={label}
        aria-disabled={disabled || undefined}
        onPointerLeave={() => onCellHover?.(null)}
      >
        {rocks.length > 0 && <RockLayer rocks={rocks} />}
        {shipLayer}
        {ROWS.map((r) => (
          <div className="grid__row" role="row" key={r}>
            {COLS.map((_, c) => {
              const coord = { r, c }
              const info = infos[r]![c]!
              return (
                <div role="gridcell" key={c} className="grid__cell-wrap">
                  <button
                    type="button"
                    ref={nav.register(coord)}
                    className={`cell ${info.className ?? ''}`}
                    tabIndex={nav.isTabStop(coord) ? 0 : -1}
                    aria-label={info.label}
                    aria-disabled={disabled || info.disabled || undefined}
                    onFocus={() => {
                      nav.setFocus(coord)
                      onCellHover?.(coord)
                    }}
                    onPointerEnter={() => onCellHover?.(coord)}
                    onPointerDown={(e) => {
                      if (!disabled) onCellPointerDown?.(coord, e)
                    }}
                    onKeyDown={(e) => nav.onKeyDown(e, coord)}
                    onClick={() => {
                      if (!disabled) onCellClick?.(coord)
                    }}
                  >
                    {info.content}
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Hit: a bold filled X. Its shape alone sets it apart from the hollow miss ring. */
export const HitMarker = () => (
  <svg className="marker marker--hit" viewBox="0 0 20 20" aria-hidden="true" data-marker="hit">
    <path d="M3.4 6.2L6.2 3.4 10 7.2l3.8-3.8 2.8 2.8-3.8 3.8 3.8 3.8-2.8 2.8-3.8-3.8-3.8 3.8-2.8-2.8 3.8-3.8z" />
  </svg>
)

/** Miss: a small hollow ring in a muted, neutral colour. */
export const MissMarker = () => (
  <svg className="marker marker--miss" viewBox="0 0 20 20" aria-hidden="true" data-marker="miss">
    <circle cx="10" cy="10" r="4" />
  </svg>
)

/** Places a ship on the 10×10 layer that sits under the grid's cell buttons. */
function shipGridArea({ origin, orientation, size }: PlacedShip): CSSProperties {
  return orientation === 'h'
    ? { gridRow: origin.r + 1, gridColumn: `${origin.c + 1} / span ${size}` }
    : { gridRow: `${origin.r + 1} / span ${size}`, gridColumn: origin.c + 1 }
}

/**
 * Greyed-out art for sunk ships, drawn under the cell buttons so focus rings, worm rings and the
 * last-shot outline stay on top. Each ship settles into the sand once, when it first mounts.
 */
export function SunkShipLayer({
  ships,
  faction,
  afloat = [],
}: {
  ships: readonly PlacedShip[]
  faction: Faction
  /** Your own ships still afloat, drawn so each type reads by shape, not colour alone. */
  afloat?: readonly PlacedShip[]
}) {
  return (
    <div className="sunk-layer" aria-hidden="true">
      {afloat.map((ship) => (
        <div
          key={ship.id}
          className={`afloat-ship afloat-ship--${ship.orientation}`}
          data-ship-id={ship.id}
          style={shipGridArea(ship)}
        >
          <ShipArt
            type={shipTypeOf(ship)}
            length={ship.size}
            orientation={ship.orientation}
            state="normal"
            faction={faction}
            decorative
            className="afloat-ship__art"
          />
        </div>
      ))}
      {ships.map((ship) => (
        <div
          key={ship.id}
          className={`sunk-ship sunk-ship--${ship.orientation}`}
          data-ship-id={ship.id}
          data-faction={faction}
          style={shipGridArea(ship)}
        >
          <ShipArt
            type={shipTypeOf(ship)}
            length={ship.size}
            orientation={ship.orientation}
            state="sunk"
            faction={faction}
            decorative
            className="sunk-ship__art"
          />
        </div>
      ))}
    </div>
  )
}

/**
 * What a shot leaves on one boulder cell: a burst that fades into a scorch mark with cracks.
 * The boulder art stays in place under it; the shape, not a colour, marks the wasted shot.
 */
export const RockMarker = ({ wasted = false }: { wasted?: boolean }) =>
  wasted ? (
    <svg className="marker marker--rock" viewBox="0 0 20 20" aria-hidden="true">
      <g className="rock__burst">
        <circle className="rock__burst-ring" cx="10" cy="10" r="7" />
        <path
          className="rock__burst-rays"
          d="M10 1v4M10 15v4M1 10h4M15 10h4M3.6 3.6l2.8 2.8M13.6 13.6l2.8 2.8M3.6 16.4l2.8-2.8M13.6 6.4l2.8-2.8"
        />
      </g>
      <circle className="rock__scorch" cx="10" cy="10" r="6.5" />
      <path
        className="rock__crack-glint"
        d="M10.5 10.5l-5.3-4.6M10.5 10.5l6-2.8M10.5 10.5l-1.3 6.4M10.5 10.5l-6.3 2.2M10.5 10.5l3.7 5.2"
      />
      <path
        className="rock__crack"
        d="M10 10L4.7 5.4M10 10l6-2.8M10 10l-1.3 6.4M10 10l-6.3 2.2M10 10l3.7 5.2M7.1 7.5l-.4 2.4M13 8.6l1.6 1.9"
      />
    </svg>
  ) : null
